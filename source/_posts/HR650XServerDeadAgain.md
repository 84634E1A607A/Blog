---
title: HR650X 又死了... 然后又活了
updated: 2026-12-25 21:57:13
date: 2026-12-25 16:15:07
description: "记录 HR650X 服务器再次神秘宕机后的排查：SOL 日志无法定位问题，转而逆向 MegaRAC BMC 固件，发现配置备份的 AES 密钥由截断倒序的 MAC 派生，且校验和因 snprintf 源目标重叠的未定义行为仅保留末字节，进而构造合法备份并利用恢复流程不校验文件类型取得 BMC root SSH。最终故障无法复现，仅确认 MCERR 是平台异常经 MCE 通道上报给两颗 CPU，CPU 侧 MCE 为警告而非关机原因。"
tags:
  - 运维
---

今年年初的时候捡垃圾了一台服务器, 当时 {% post_link HR650XServer#似了 "出了一些神秘问题" %}, 拔电重启解决了. 之后一直没出啥问题, 我也没怎么管. 结果昨天它又似了, 还刚好死在下周我有 4 个小组报告的前夜. 但是今年一年 AI 的发展可谓是日新月异, 现在在最先进的 AI 加持下... 我还是没看懂 (

<!-- more -->

## BMC SSH

但是也不是完全没有收获. 这次, 我成功弄到了我的 BMC 的 SSH root shell, 用来诊断. 这次我下载了 SOL log, 结论是, 屁用没有, 因为不是系统的故障, SOL 只能看到... 戛然而止的 OS log.

于是, 考虑到之前发现 {% post_link GooxiAS4110GServer "MegaRAC 的 BMC 能拿到 SSH root shell, 之后里面能干很多事" %}, 显然对诊断神秘问题大有帮助, 于是我研究了一下咋把这个机器的 BMC 给捅穿.

第一步是打开 SSH 服务. 这一步很常规; 但是打开之后, 用 sysadmin 账号和默认密码并不能登录.

然后考虑一种提权的经典方法, 备份 config, 然后修改其中部分内容, 然后恢复 config, 是不是听上去很对? 于是我就下载了 config 备份. 但是下下来之后发现并不可读.

于是直接扔给了 DeepSeek, DeepSeek 立刻发现这玩意极其高熵, 看上去像是加密的. 于是我把 BMC 的固件扔给了他让他自己去研究咋回事.

简单地说: 为了防止这类攻击, BMC 把备份的配置文件用 AES 加密, 然后用了一个 **本来应该是校验和的东西** 校验. 但是既然 config 备份是为了防止 BMC 炸了, 那么他的密码就不能依赖随机数, 必须从 BMC 的稳定信息派生.

派生的方式是... 引用 DeepSeek 的话:

> 读出来的确实是 MAC——但代码有两个 bug 叠在一起，实际进密码的不是完整的 MAC，而是“MAC 前 4 字节 + 状态/长度头”的倒序串。

在我电脑上:

```sh
ipmitool raw 0x0a 0x11 0x00 0x84 0x01 0x06
> 06 e0 4f 43 ef 1d 32
```

实际的返回前面还有一个字节的 0x00 状态码, 然后代码截取了前 6 字节, 倒序, 得到 "EF434FE00600", 拼接上硬编码的一个后缀 "-004a66", 送进 OpenSSL 的 EVP_BytesToKey 派生 key/iv.

```c
EVP_BytesToKey(EVP_aes_256_cbc(), EVP_md5(),
               salt,                      // 8 字节固定常量: 09 '1' '2' '3' '4' '5' '6' '7'
               pass, strlen(pass),
               10,                        // count = 10
               key, iv);
```

然后用 AES-256-CBC, PKCS#7 加密.

这样之后我们得到了明文的备份文件, Agent 把 `/conf/passwd` 的 sysadmin shell 改成了 `/bin/sh`, 然后在 `/conf/shadow` 里面自助了一个 SHA512 的密码, 把 `/conf/default_sh` 写了一个兜底的 `default_shell="/bin/sh"`, 在 `/conf/ssh_server_config` 里面打开了 root login + password auth.

然后说如何构造新的可以被接受的 config... 还有一关 如校验和:

> 它原本想做的
>
> // 1. 内容后面临时追加一行 KEY=<名字>
> //    AddCheckSumKey() 把 "\nKEY=megaracsp" 写到 /tmp/conf.bak 末尾
> //    （"megaracsp" 来自表 GetCheckSumKey，索引取文件头 $$$CheckSumKeyIndex=1）
> // 2. 对"内容 + KEY 行"整体算 SHA-1（20 字节）
> // 3. 把 20 字节转成 40 个十六进制字符，作为文件最后 40 字节
> // 4. 写回时只写原始内容（去掉 KEY 行）+ 这 40 字节
>
> 即：trailer = hex(SHA1(content + "\nKEY=megaracsp"))，设计上应该是 40 个 hex 字符。

结果呢... 实际上汇编写的是类似:

```c
char buf[40] = {0};               // 栈上先清零
for (i = 0; i < 20; i++) {
    if (i == 0)
        snprintf(buf, 40, "%02x", digest[0]);
    else
        snprintf(buf, 40, "%s%02x", buf, digest[i]);   // ← 源和目标同一个 buf
}
write(fd, buf, 40);
```

glibc 的 `snprintf` 在开始格式化前会先把目标缓冲区的第一个字节置 `\0` (这是一个 UB...), 于是 `%s` 读到的 buf 已经是空串, 只剩 `%02x` 把当前这个字节写成 2 个 hex 字符. 每轮循环都把上一轮结果覆盖掉, 所以循环结束时 buf 里只有最后一个字节(`digest[19]` 的 2 个 hex 字符 + `\0`).

所以这个又神秘没啥用的逻辑对上之后, 后面 restore backup 做的就是把 backup 里面所有的文件引用依次写入, **不校验文件是啥**, 任意文件都能覆盖. 于是我非常愉快拿到了 BMC 的 root SSH.

## 无法复现的故障

昨天下午机器突然死去, 此时直接在 BMC 上启动, 成功. 运行了 2h 左右又炸, 启动, 运行了 2min 不到, 又死, 启动, 5s 不到, 死, 之后再也观察不到启动了. 下午我有事没法专心 debug, 遂让在机房的同学帮我拔插了电源, 启动.

又运行了 1h 多, 又死. 此时我开始 debug, 但是在上述攻打 BMC SSH 的过程中, 有人非常积极帮我重新上电了. 之后, 利用 BMC SSH, 我们尽可能还原了当时的故障现场, 但是并没有什么卵用, 感觉一切正常. 唯一的收获是, 确认了那个鬼 MCERR 并不是 CPU 真的坏了, 它实际上是 Platform 上的异常通过 MCE 通道上报给了两颗 CPU; 而且 CPU 的 MCE 是 warning, 不会导致关闭, 导致关闭的另有信号.

之后再也没坏过, 遂作罢.
