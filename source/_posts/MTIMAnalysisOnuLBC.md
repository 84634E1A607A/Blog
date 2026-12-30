---
title: uLBC 的自动化中间相遇分析
updated: 2026-12-30 17:20:50
date: 2026-12-30 14:27:43
description: "本文整理了 uLBC 自动化中间相遇分析的研究内容, 围绕依赖锥部分匹配, 差分序列匹配 (DS-MITM) 与积分 MITM 两条技术路线, 结合结构核约简, 前缀分段查表, 多区分器联合匹配与密钥筛选, 给出 7 轮 uLBC-128 约 2 的 23.90 次方时间的完整主密钥恢复方案, 并评估 9 至 12 轮的攻击复杂度."
tags:
  - 技术
  - 网络安全
---

本文由对称密码分析课程大作业的研究内容整理而成, 围绕 uLBC 的自动化中间相遇分析展开, 采用差分序列匹配 (DS-MITM) 与积分 MITM 两条技术路线, 结合依赖锥的独立密钥信息量分析, 结构核约简, 前缀分段查表以及多区分器联合密钥恢复等方法, 在 7 轮 uLBC-128 上以约 $2^{23.90}$ 的时间复杂度恢复完整的 128 bit 主密钥.

<!-- more -->

<style>
.post-content i { font-style: normal; } 
.post-content .ulbc-res { color: #9d4a70; font-weight: 600; }
.post-content .ulbc-fwd { color: #1f6aa5; }
.post-content .ulbc-bwd { color: #a45312; }
.post-content .ulbc-match { color: #0f6b56; }
.post-content .ulbc-fig { flex: 0 1 250px; display: flex; flex-direction: column; align-items: center; text-align: center; }
.post-content .ulbc-fig p { margin: 4px 0; }
.post-content .ulbc-step { white-space: nowrap; }
.post-content .ulbc-meet { padding: 2px 0 6px; margin: 10px 0 16px; }
.post-content .ulbc-meet > p { display: flex; align-items: center; margin: 0; padding-top: var(--meet-pt, 0); font-size: 16px; }
.post-content .ulbc-toward { flex: 1 1 70px; display: flex; align-items: center; position: relative; min-width: 60px; margin: 0 12px; }
.post-content .ulbc-toward-line { flex: 1; height: 2px; background: currentColor; position: relative; }
.post-content .ulbc-toward-line::after { content: ""; position: absolute; right: -1px; top: -4px; border: 5px solid transparent; border-left-color: currentColor; border-right: 0; }
.post-content .ulbc-bars > p { margin: 0; }
.post-content .ulbc-bars > p:first-child { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; margin-bottom: 8px; color: #9d4a70; font-size: .9em; }
.post-content .ulbc-bars > p:not(:first-child) { display: grid; grid-template-columns: var(--cols); align-items: center; gap: 10px; margin: 6px 0; }
.post-content .ulbc-bars > p:not(:first-child) > span:last-child { text-align: right; }
.post-content .ulbc-bartrack { display: block; height: var(--bh, 14px); }
.post-content .ulbc-bartrack i { display: block; height: var(--bh, 14px); background: #b07d97; }
.post-content .ulbc-roundsplit > p:first-child { display: grid; grid-template-columns: var(--cols1, 2fr 3fr); margin: 0 8px; }
.post-content .ulbc-roundsplit > p:first-child > span { position: relative; text-align: center; padding-bottom: 6px; border-bottom: 2px solid currentColor; }
.post-content .ulbc-roundsplit > p:first-child > span::after { content: ""; position: absolute; right: 0; bottom: -8px; width: 2px; height: 12px; background: currentColor; }
.post-content .ulbc-roundsplit > p:first-child > span:first-child::before { content: ""; position: absolute; left: 0; bottom: -8px; width: 2px; height: 12px; background: currentColor; }
.post-content .ulbc-roundsplit > p + p { display: grid; grid-template-columns: var(--cols2, 30% 20% 50%); margin: 8px 0 0; font-size: .9em; color: #6b6570; }
.post-content .ulbc-roundsplit > p + p > span:nth-child(2) { text-align: center; }
.post-content .ulbc-roundsplit > p + p > span:last-child { text-align: right; }
.post-content .ulbc-flow > p { margin: 3px 0; }
.post-content .ulbc-branches { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 24px; width: 100%; }
.post-content .ulbc-join { position: relative; width: 100%; height: 24px; margin: 2px 0; color: #6b6570; }
.post-content .ulbc-join::before { content: ""; position: absolute; top: 0; left: 25%; width: 50%; height: 9px; border: 2px solid currentColor; border-top: none; }
.post-content .ulbc-join::after { content: ""; position: absolute; bottom: 0; left: calc(50% - 7px); width: 14px; height: 17px; background: currentColor; clip-path: polygon(43% 0, 57% 0, 57% calc(100% - 9px), 100% calc(100% - 9px), 50% 100%, 0 calc(100% - 9px), 43% calc(100% - 9px)); }
.post-content .ulbc-down { display: inline-block; position: relative; width: 24px; height: 22px; margin: 2px auto; color: #6b6570; }
.post-content .ulbc-down::before { content: ""; position: absolute; top: 0; left: 50%; width: 2px; height: 14px; margin-left: -1px; background: currentColor; }
.post-content .ulbc-down::after { content: ""; position: absolute; bottom: 0; left: calc(50% - 6px); width: 12px; height: 8px; background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.post-content .ulbc-sw-added { background: repeating-linear-gradient(45deg, #e3f4ee 0 5px, #8fcfbb 5px 8px); }
.post-content .ulbc-lift-item { display: flex; flex-direction: column; align-items: center; text-align: center; flex: 0 0 auto; max-width: 196px; }
.post-content .ulbc-lift-item p { margin: 2px 0; }
@media screen and (max-width: 700px) {
  .post-content .ulbc-roundsplit > p:first-child { grid-template-columns: 1fr 1fr; }
  .post-content .ulbc-roundsplit > p + p { grid-template-columns: 1fr 1fr; }
  .post-content .ulbc-roundsplit > p + p > span:last-child { display: none; }
}
@media (prefers-color-scheme: dark) {
  .post-content .ulbc-res { color: #feb0d1; }
  .post-content .ulbc-fwd { color: #7cc0f2; }
  .post-content .ulbc-bwd { color: #f2a766; }
  .post-content .ulbc-match { color: #5fd6b3; }
  .post-content .ulbc-bars > p:first-child { color: #feb0d1; }
  .post-content .ulbc-bartrack i { background: #9a7084; }
  .post-content .ulbc-roundsplit > p + p { color: #b5b0ba; }
  .post-content .ulbc-join, .post-content .ulbc-down { color: #b5b0ba; }
  .post-content .ulbc-sw-added { background: repeating-linear-gradient(45deg, #1c2f2a 0 5px, #2f6f5e 5px 8px); }
}
</style>

本文首先分析依赖锥部分匹配的计算代价, 继而讨论差分序列匹配 (DS-MITM) 与积分 MITM 两类区分方法, 最后给出多区分器联合密钥恢复的复杂度评估与实验结果.

## 研究目标与主要结果

中间相遇攻击 (Meet-in-the-Middle, MITM) 与中间人攻击属于不同的密码分析模型. 研究过程中, 本文借助自动化搜索代理 (Agent) 对搜索空间进行大规模枚举, 并结合人工调优确定搜索策略, 得到各版本的缩减轮数覆盖结果如下:

| 版本 | DS-MITM | 积分 MITM |
| --- | --- | --- |
| uLBC-128 | 8 轮 | 9 轮 |
| uLBC-256 | 9 轮 | 9 轮 |
| uLBC-384t | 10 轮 | 12 轮 |

其中, 针对 7 轮 uLBC-128, 本文选取多个平衡位置分别执行筛选, 并将所获得的密钥方程联立求解, 最终在约 2 的 23.9 次方的计算量下恢复全部 128 位主密钥.

## uLBC 的轮函数与密钥编排

在 uLBC 的单个常规轮中, 状态首先通过 S 盒对每个 4 位单元执行非线性替换, 随后异或轮常数, 再依次进行单元位置置换, 按列混合以及本轮轮密钥异或运算, 从而得到下一轮的状态输入.

<div style="text-align:center; margin:14px 0; font-size:15px">

$X_{r-1}$ → <span class="ulbc-step">S 盒替换</span> → <span class="ulbc-step">加轮常数</span> → <span class="ulbc-step">位置置换</span> → <span class="ulbc-step ulbc-res">列混合</span> → <span class="ulbc-step">加轮密钥</span> → $X_r$

</div>

三个版本的分组长度均为 128 位, 图中每个状态格对应 4 位, 即一个半字节. 在中间相遇分析的依赖关系刻画中, 对单个半字节依赖传播范围影响最为显著的步骤为列混合.

![uLBC 状态格: 位置 8 的输出取决于同列的 9, 10, 11 三个输入](MTIMAnalysisOnuLBC/fig-grid-structure.svg)

$$W_8 = U_9\oplus U_{10}\oplus U_{11}$$

以图中第 3 列为例, 列混合后, 紫色的第 8 号单元由蓝色的第 9, 10, 11 号单元异或得到; 随后的位置置换将同一列的单元分散至不同列. 因此经过若干轮迭代后, 仅计算单个中间位置便可能涉及大量输入单元与轮密钥单元.

由于各轮密钥均为主密钥的线性函数, 同一主密钥比特在不同轮次中的重复出现可合并为一次枚举. 将相关线性关系组成矩阵并求秩, 即可精确确定需要枚举的独立密钥比特数.

$$\mathrm{RK}_r=A_r\mathbf{k},\quad A_r\in\mathbb F_2^{128\times K}$$

## 依赖锥部分匹配的计算代价

本文首先借鉴 Dong 等人在 CRYPTO 2021 提出的自动化中间相遇方法, 将该框架中的正向与反向依赖分析以及部分匹配模型迁移至 uLBC.

传统中间相遇攻击在状态中间选取一组匹配位置, 分别从明文侧正向计算与密文侧逆向推导至该位置, 并比较两侧所得数值. 为计算这些中间值, 需沿轮函数逐层追踪所依赖的状态单元与密钥单元, 由此形成的集合即为依赖锥.

<div class="ulbc-meet">

<span class="ulbc-fwd">明文侧正向计算 <i>$k_f$</i></span><span class="ulbc-toward ulbc-fwd"><span class="ulbc-toward-line"></span></span><span class="ulbc-match">匹配 <i>$X_m[M]$</i></span><span class="ulbc-toward ulbc-bwd"><span class="ulbc-toward-line" style="transform:scaleX(-1)"></span></span><span class="ulbc-bwd">密文侧逆向计算 <i>$k_b$</i></span>

</div>

选取 $t$ 个匹配单元时, 每对明密文可提供 $4t$ bit 的过滤条件, 而正反两侧合计涉及 $k_u$ bit 独立密钥信息.

$$\log_2 T\approx\max\bigl(k_f,k_b,\,k_u-4t,\,K-k_u\bigr)$$

式中的四项分别刻画四类开销: 前两项对应正反两侧各自需要枚举的密钥比特数; 由于两侧涉及的密钥信息存在重叠, 将其合并后求秩即可得到两侧共同使用的独立密钥比特数; 当匹配一个半字节时, 首对明密文能够筛除约 15/16 的错误候选, 对应时间指数减少 4; 最后一项则对应两侧均未涉及, 仍需额外补全的密钥比特数.

以 4 轮 uLBC-128 在 $X_1[17]$ 处匹配的配置为例, 两侧依赖锥在主密钥半字节上的落点及位数核算如下图所示.

<div class="ulbc-meet" style="margin:16px 0 6px; font-size:17px">

<span class="ulbc-fwd" style="font-size:17px">明文 <i>$P$</i></span><span class="ulbc-toward ulbc-fwd" style="gap:8px; font-size:17px"><span class="ulbc-step">正向 1 轮</span><span class="ulbc-toward-line"></span></span><span class="ulbc-match" style="font-size:17px">匹配 <i>$X_1[17]$</i></span><span class="ulbc-toward ulbc-bwd" style="gap:8px; font-size:17px"><span class="ulbc-toward-line" style="transform:scaleX(-1)"></span><span class="ulbc-step">逆向 3 轮</span></span><span class="ulbc-bwd" style="font-size:17px">密文 <i>$C$</i></span>

</div>

<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px 20px;align-items:start;margin:0 0 4px">

<div>

![主密钥半字节依赖: 蓝色为正向独有的 3 个半字节, 橙色为逆向独有的 13 个半字节, 绿色为两侧共享的第 31 号半字节, 浅色为未涉及的 15 个半字节](MTIMAnalysisOnuLBC/fig-dependency-example.svg)

</div>

<div>

![依赖位数: 正向 4 个半字节 16 bit, 逆向 14 个半字节 56 bit, 共享第 31 号半字节 4 bit, 并集 17 个半字节 68 bit, 并集外 15 个半字节 60 bit](MTIMAnalysisOnuLBC/fig-dependency-bits.svg)

</div>

</div>

取分割点 $m=1$ 与匹配单元 $M=\{17\}$, 即两侧在第 1 轮结束后的 $X_1[17]$ 处相遇. 明文侧计算该单元只需使用 $\mathrm{RK}_1[17]$ 以及 $\mathrm{RK}_0[10,20,31]$, 映射回主密钥后落在第 10, 15, 20, 31 号半字节上, 共 $k_f=16$ bit. 密文侧自密文逆向推导 3 轮到同一位置, 依赖 14 个主密钥半字节, 即 $k_b=56$ bit; 其中第 31 号半字节与明文侧重合, 两侧共享 4 bit, 并集共含 17 个主密钥半字节, 因此 $k_u=68$ bit. 建立匹配表时枚举明文侧的 16 bit, 得到 $2^{16}$ 项表项; 首对已知明密文在 $X_1[17]$ 上匹配一个半字节, 提供 4 bit 过滤信息, 将 $2^{68}$ 个并集候选缩减至 $2^{68-4}=2^{64}$ 个. 其余 16 对明密文继续在该 68 bit 空间中筛选, 最后对并集之外的 $128-68=60$ bit 逐一试验加密. 该配置共需 $\lceil 68/4\rceil=17$ 对已知明密文, 四项时间指数分别为 16, 56, 64 与 60, 总时间由首对匹配后的候选筛选主导, 为 $2^{64}$.

![uLBC-128 从二至八轮, 部分匹配的最小时间指数依次为 52, 56, 64, 76, 100, 116, 128](MTIMAnalysisOnuLBC/fig-partial-chart.svg)

针对每一轮数, 本文均对分割点与匹配位置进行了系统搜索. 由上图可见, 5 轮时的最小时间指数为 76, 至 7 轮上升至 116; 达到 8 轮后, 无论选取何种匹配位置, 至少有一侧需要枚举完整的 128 位密钥.

当直接计算中间状态的代价过高时, 可进一步考虑仅对一组明文之间的差分进行匹配.

## 差分序列匹配 (DS-MITM)

为降低直接计算中间状态所需的密钥信息量, 本文进一步借鉴 Shi 等人在 EUROCRYPT 2023 提出的方法, 引入差分序列匹配技术.

以 5 轮 uLBC 为例, 在给定后 3 轮密钥的假设下, 攻击者可由密文逆向推导出第 2 轮结束时第 17 号单元的值, 而候选密钥的正确性则可通过 Demirci 与 Selçuk 提出的 DS-MITM 方法利用完整差分序列加以检验.

<div class="ulbc-meet">

<span class="ulbc-fwd">明文侧正向推导 2 轮</span><span class="ulbc-toward ulbc-fwd"><span class="ulbc-toward-line"></span></span><span class="ulbc-match">匹配 <i>$\Delta X_2[17]$</i> 的序列</span><span class="ulbc-toward ulbc-bwd"><span class="ulbc-toward-line" style="transform:scaleX(-1)"></span></span><span class="ulbc-bwd">密文侧逆向推导 3 轮</span>

</div>

| $P[14]$ | $P[21]$ | $X_2[17]$ | 与参考值异或 |
| --- | --- | --- | --- |
| `0` | `0` | `C` | 参考明文 |
| `1` | `0` | `6` | `6` $\oplus$ `C` $=$ `A` |
| `0` | `1` | `6` | `6` $\oplus$ `C` $=$ `A` |
| `1` | `1` | `C` | `C` $\oplus$ `C` $=$ `0` |

表中假设密钥全为零, 其余明文单元取值均为 `0`, 半字节均采用十六进制表示; 该组明文仅改变第 14, 21 号单元, 两个单元各自遍历 16 种取值, 其全部组合构成一组 $\delta$-set.

以第一行作为参考值, 按约定明文顺序排列其余各行相对于参考值的差分, 所得差分序列为 <span class="ulbc-match">(<code>A</code>, <code>A</code>, <code>0</code>, ...)</span>

以表中数据为例: 仅改变明文第 14 与第 21 号半字节即可生成 256 个选择明文; 其中第 1 行为参考明文, 经 2 轮加密后第 17 号单元的值为 `C`; 第 2 行仅改变第 14 号单元, 对应输出变为 `6`, 与 `C` 异或得到 `A`. 若能够获知第 2 轮结束时的差分状态, 即可通过枚举后 3 轮密钥逆向推导该状态, 并依据差分序列的一致性完成候选密钥筛选.

在实际攻击场景中, 攻击者可直接获取的观测数据仅限于明文及其对应密文, 无法直接获知第 2 轮结束时的中间状态, 其需由密文侧逆推间接获得. 因此, 本文将差分序列检验转化为可在明密文对上执行的预计算与查表流程.

在预计算阶段, 明文侧将所有可能的差分序列存入查找表; 在线阶段, 密文侧按相同顺序逆向推导差分序列, 若待检序列未出现在查找表中, 则该候选密钥被排除.

### 差分序列与两轮区分器

由于前述差分序列以全 0 密钥假设建立, 真实密钥未知, 因此若从密文侧逆推得到第一项差分 `7` 时不一定能直接丢弃, 需结合完整序列进行判定: 例如对同样的两条明文, 若将全零密钥的第 14 号单元改为 `2`, 2 轮后第 17 号单元的差分恰为 `7`.

沿用上文的 256 个选择明文, 仅改变主密钥第 14 号单元, 其余密钥单元均取 `0`:

| $K[14]$ | 参考明文的 $X_2[17]$ | 第二条明文的 $X_2[17]$ | 第一项差分 | 差分序列 |
| --- | --- | --- | --- | --- |
| `0` | `C` | `6` | `6` $\oplus$ `C` $=$ `A` | <span class="ulbc-match">(<code>A</code>, <code>A</code>, <code>0</code>, ...)</span> |
| `2` | `E` | `9` | `9` $\oplus$ `E` $=$ `7` | <span class="ulbc-match">(<code>7</code>, <code>A</code>, <code>F</code>, ...)</span> |

在未知真实差分序列的前提下, 可将所有可能的序列预先存入查找表; 使用正确密钥逆推得到的完整序列必然属于该表, 因此表项匹配即可作为候选密钥筛选的依据.

然而若对所有密钥逐一建表, 所需的时间与空间复杂度均超出实际可行范围. 为此, 本文从已知明文差分出发, 分析构造差分序列所需枚举的最小参数集合.

![两条明文的 14 号单元为 0 和 1. 密钥单元为 0 时, 差分依次为 1, 8, A. 密钥单元为 2 时, 差分依次为 1, 4, 7. 两条路径都经过第一轮的 31 号单元, 最后在第二轮的 17 号单元计算差分.](MTIMAnalysisOnuLBC/fig-sbox-trace.svg)

如图所示, 两条明文第 14 号单元的取值分别为 `0` 与 `1`; 上方轨迹对应全零密钥, 下方轨迹则将密钥第 14 号单元设为 `2`. 由于轮密钥异或不改变差分, 即 (`0` $\oplus$ $k$) $\oplus$ (`1` $\oplus$ $k$) $=$ `1`, 两条明文叠加同一轮密钥时密钥项在差分计算中相互抵消, 因而两组配置的输入差分均为 `1`; 轮常数同样抵消, 位置置换与列混合均可直接作用于差分.

2 轮后差分由 `A` 变为 `7` 的原因可由第 1 轮 S 盒解释: S 盒的输出差分取决于输入值, 即 $\Delta y=S(x)\oplus S(x\oplus\Delta x)$; 上方轨迹将输入 `0` 与 `1` 映射为 `8` 与 `0`, 输出差分为 `8`; 下方轨迹将输入 `2` 与 `3` 映射为 `1` 与 `5`, 输出差分为 `4`. 在列混合运算中, 另外两项均为 `8`, 异或后相互抵消, 因此上述两组差分分别传递至第 31 号单元.

经过第 2 轮 S 盒后, 上方轨迹的输出为 `2` 与 `8`, 下方轨迹的输出为 `0` 与 `7`. 计算第 17 号单元时, 两条轨迹均需异或相同的常数 `C` 与 `2`, 因而差分保持不变; 如最右侧所示, 上方轨迹由 `C` 与 `6` 异或得到 `A`, 下方轨迹由 `E` 与 `9` 异或得到 `7`.

上述计算仅得到差分序列的第一项; 为确定第二项, 将表中第三条明文与参考明文进行比较, 该明文仅改变第 21 号单元. 第 1 轮列混合中的两个 `8` 之一即来源于第 21 号单元, 此时该位置取值变为 `0`, 两项异或结果由 `0` 变为 `8`, 从而确定序列的第二项.

因此, 计算完整差分序列时, 第 1 轮需考虑第 14 与第 21 号单元; 其余位置的输入差分均为 `0`, 对应输出差分亦恒为 `0`. 对这两个位置而言, 除已知输入差分外, 还需确定参考明文在该处的 S 盒输入值, 即对应关系式中的 $x$; 每个待枚举的 $x$ 构成一个参数.

进一步考察第 2 轮列混合中的 `C` 与 `2`: 在同一密钥下加密上述 256 条明文时, 这两项是否随明文变化, 直接决定参数空间的大小.

下图三幅状态格均表示第 1 轮结束时的状态 $X_1$, 分别刻画从明文第 14, 21 号单元正向推导与从 $X_2[17]$ 反向推导所涉及的依赖关系.

<div style="display:flex;flex-wrap:wrap;gap:14px 22px;justify-content:center;align-items:flex-start;margin:16px 0">

<div class="ulbc-fig">

![第一轮可能活动的位置为 28, 29, 30, 31](MTIMAnalysisOnuLBC/fig-grid-type-x.svg)

<span class="ulbc-fwd">typeX 差分可能非零的位置</span>

</div>

<div class="ulbc-fig">

![第一轮反向依赖位置为 10, 20, 31](MTIMAnalysisOnuLBC/fig-grid-type-y.svg)

<span class="ulbc-bwd">typeY 影响目标输出的位置</span>

</div>

<div class="ulbc-fig">

![第一轮交集只含位置 31](MTIMAnalysisOnuLBC/fig-grid-type-z.svg)

<span class="ulbc-match">typeZ 两者的交集</span>

</div>

</div>

为确定上述两项是否随明文变化, 将上述两轮之间的状态展开分析. 如左图所示, 第 14 与第 21 号单元经位置置换后分别落入第 30 与第 29 号单元, 二者恰好位于同一列; 经列混合后, 仅该列的第 28 至第 31 号单元可能出现非零差分.

中图显示, 第 2 轮计算第 17 号输出需使用同列的第 16, 18, 19 号单元; 沿位置置换逆向追溯, 三者分别对应第 20, 10, 31 号单元. 前述 `C` 与 `2` 正是第 20 与第 10 号单元经 S 盒变换后的输出.

对照左图可知, 第 20 与第 10 号单元均位于蓝色列之外, 因此在密钥固定时二者对整组明文保持不变, 并在差分计算中相互抵消; 反之, 第 28, 29, 30 号单元的差分虽可能变化, 但计算第 17 号输出时并未涉及这些单元.

如右图所示, 前后两个依赖集合的交集仅包含第 31 号单元, 其第 1 轮差分已在前面确定; 为计算该单元经过第 2 轮 S 盒后的差分, 还需知道参考明文在该位置的具体取值, 此即第三个参数.

综合第 1 轮的两个参数, 共需确定 3 个半字节的取值. 固定这三个值即可计算全部 255 个差分组成的完整序列, 遍历其所有取值恰好得到 4,096 条不同序列.

由此即构造出一个 2 轮差分序列区分器. 在全部 255 个半字节构成的序列空间中, 可能序列总数为 2 的 1020 次方; 然而对于上述明文集合, 任意密钥下 2 轮 uLBC 产生的差分序列均属于该 4,096 条序列构成的查找表, 而随机置换所得序列落入该集合的概率极低. 因此, 仅需一次查表即可高概率区分 2 轮 uLBC 与随机置换.

此处称为 2 轮区分器, 是因为差分序列的检验在第 2 轮结束时执行; 若将相同检验改在第 4 轮结束时进行, 则对应 4 轮区分器. 区分器的有效轮数受参数数量与表规模的共同约束.

每增加一个半字节参数, 查找表规模即扩大 16 倍. 记 $A$ 与 $B$ 分别为输入与输出端的活跃半字节集合, $s=|A|$, $t=|B|$. 为确定不同轮数下可行的最小参数规模, 本文在 2 至 8 轮穷举 $s\in\{1,2\}$ 与 $t\in\{1,2,3,4\}$ 的全部输入输出组合; 在 9 至 12 轮重点枚举 $t\in\{1,4\}$, 并利用参数量随输出集合扩大而单调不减的性质评估其余规模. 2 至 7 轮有效区分器的最少参数个数如下表所示:

| 区分器轮数 | 最小参数个数 $z$ | 参数元组数 | 代表性 $A\to B$ |
| --- | --- | --- | --- |
| 2 | 2 | $2^8$ | $\{0\}\to\{4\}$ |
| 3 | 3 | $2^{12}$ | $\{0\}\to\{0\}$ |
| 4 | 4 | $2^{16}$ | $\{0\}\to\{6\}$ |
| 5 | 21 | $2^{84}$ | $\{0\}\to\{8,9\}$ |
| 6 | 48 | $2^{192}$ | $\{0\}\to\{12,13,14,15\}$ |
| 7 | 81 | $2^{324}$ | $\{0,15\}\to\{0\}$ |

表中参数元组数为 $2^{4z}$, 随 $z$ 每增加 1 即扩大 16 倍. 4 轮区分器最少仅需 4 个参数, 对应 $2^{16}$ 项预计算表; 5 轮区分器的最小参数个数增至 21, 参数元组数达到 $2^{84}$, 6 轮与 7 轮更分别升至 $2^{192}$ 与 $2^{324}$, 均无法用于实际预计算. 因此, 本文在 uLBC 的 DS-MITM 密钥恢复中选用 4 轮以内的短区分器, 其余轮次则由密文侧逆向计算完成.

### 结构核与前缀分段查表

在密文侧逆向计算过程中, 不同尾部密钥赋值可能产生完全相同的中间状态, 从而形成可预先识别的重复计算; 本文在正式计算前对这部分等价关系进行显式刻画.

以固定密文并更换一组尾部密钥的情形为例: 经过逆列混合时, 同列 3 个轮密钥半字节的差异将异或并送入同一个逆 S 盒入口. 当第一处与第二处发生相同幅度的改变而第三处保持不变时, 两个差异恰好抵消, 进入逆 S 盒的值与原始赋值完全相同.

同列三个轮密钥半字节的差异记为 $a, b, c$, 其满足:

$$a\oplus b\oplus c=\mathtt{0}$$

该构造避免了直接刻画 S 盒的非线性映射: 只要保证逆 S 盒入口无差异, 其输出差异必然为零. 维持入口不变仅需 4 条二元线性方程; 对依赖锥内所有相关入口以及最终匹配位置均施加相同约束, 即得到约束矩阵 $E$.

要求各逆 S 盒入口与匹配位置处的差异均为 `0`, 即:

$$E\Delta\mathbf{k}=0,\quad r_E=\operatorname{rank}(E)$$

在 $k_b$ 维尾部密钥空间中, 同一陪集内的所有赋值均产生相同的差分序列.

满足上述齐次线性方程的密钥差异构成一个线性子空间, 称为结构核. 对任意给定的尾部密钥赋值, 叠加结构核中的任意差异均保持匹配结果不变; 由此形成的一整组等价赋值构成该子空间对应的陪集.

据此, 在线阶段每个陪集仅需选取一个代表进行计算, 所需代表总数由约束矩阵的秩决定; 陪集内部的剩余自由度则在最终主密钥检验阶段统一处理.

上述分析约简了需要枚举的候选数量; 接下来评估单个候选代表所需承担的计算开销.

以 4 轮区分器为例, 每组包含 16 个密文. 计算时先处理参考密文, 随后逐个追加差分, 每得到一个差分便查询表中是否仍存在以该前缀开头的候选序列.

<div class="ulbc-bars" style="max-width:540px;margin:10px auto 14px;--cols:32px 1fr 74px;--bh:18px">

<span>前缀长度</span><span>错误候选通过率 (估计)</span>

<span style="text-align:center">1</span><span class="ulbc-bartrack"><i style="width:93.75%"></i></span><span>93.75%</span>

<span style="text-align:center">2</span><span class="ulbc-bartrack"><i style="width:82.03%"></i></span><span>82.03%</span>

<span style="text-align:center">3</span><span class="ulbc-bartrack"><i style="width:66.65%"></i></span><span>66.65%</span>

<span style="text-align:center">4</span><span class="ulbc-bartrack"><i style="width:42.21%"></i></span><span>42.21%</span>

<span style="text-align:center">5</span><span class="ulbc-bartrack"><i class="ulbc-res" style="background:currentColor;width:5.47%"></i></span><span>5.47%</span>

</div>

平均可减少约 **69.3%** 的密文处理量, 且最终保留的候选集合与完整计算完全一致.

由图中结果可见, 前 4 个差分均匹配的错误候选约占 42%; 再增加一个差分后, 通过率降至约 5.5%, 从而使大部分密文无需继续处理.

在错误序列近似服从均匀分布的模型下, 将各步需要读取下一个密文的概率累加并计入参考密文, 平均仅需处理 4.905 个密文. 由于完整序列匹配必然蕴含其每一段前缀均匹配, 前缀失配时的提前终止不会改变最终筛选结果.

此外, 该分析表明筛选阶段所需的选择明文可由 256 个减少至 16 个.

### 五轮 uLBC-128 的 DS-MITM 实例

将上述步骤应用于前面的 5 轮实例: 攻击划分为前 2 轮区分器与后 3 轮密文侧扩展两部分, 匹配点位于第 2 轮结束时的第 17 号半字节.

<div class="ulbc-roundsplit" style="margin:12px 0 16px">

<span class="ulbc-fwd">两轮区分器</span><span class="ulbc-bwd">三轮密文侧扩展</span>

<span>明文 <i>$A=\{14,21\}$</i></span><span class="ulbc-match">匹配 <i>$X_2[17]$</i></span><span>密文</span>

</div>

| 阶段 | 所用信息 | 计算规模 |
| --- | --- | --- |
| 构造差分序列 | 两个活动半字节, 共 256 个选择明文 | 255 个差分, 1,020 bit |
| 建立参数表 | $X_0[14],\;X_0[21],\;X_1[31]$ | 4,096 项, 约 0.5 MiB |
| 筛选尾部密钥 | 尾部秩 56, 结构核维数 4 | $2^{52}$ 个陪集代表 |
| 恢复初始密钥 | 由两个 $X_0$ 参数确定 $K[14],K[21]$ | 新增 8 bit 独立信息 |

第 14 与第 21 号单元各有 16 种取值, 组合后共生成 256 个选择明文; 去除参考明文后, 序列包含 255 个差分 (实际确定唯一序列所需的差分数量可少于该上界). 第 1 轮开始前对应两个参数, 第 1 轮结束后则对应上述第 31 号单元, 三个半字节共计 12 bit, 由此构成 4,096 项参数表.

在密文侧, 逆向推导 3 轮需要 56 位独立密钥信息, 其中结构核占 4 维, 因而需枚举 2 的 52 次方个陪集代表. 基于该表的前缀分布, 在 2 轮区分器下, 每个错误候选平均需处理约 3.47 个密文.

当候选匹配成功时, 可由表中读取最前面的两个参数, 分别与参考明文异或, 从而恢复两个主密钥半字节. 实验核验了这 8 位的恢复结果; 结合尾部枚举得到的 52 位信息, 仍有 68 位密钥待确定, 主要计算开销由此转移至最终密钥检验阶段.

匹配完成后仍需对 <span class="ulbc-res"><i>$2^{128-52-8}=2^{68}$</i></span> 个候选主密钥执行检验.

然而随着区分器轮数增加, 查找表规模呈指数增长; 5 轮区分器需要 240YiB (TiB, PiB, EiB, ZiB, YiB) 存储空间, 远超现有内存容量. 因此需要进一步探索存储效率更高的区分方法.

## 积分 MITM

### 五轮积分区分器

积分 MITM 方法直接检验状态的异或和, 省去差分序列表的构造: 令明文第 4, 5, 6, 7 与 120 位遍历全部取值, 其余 123 位保持固定, 由此得到的 32 个明文构成一个立方体 (cube).

在同一密钥下经 5 轮加密后, 第 2 号单元 32 个取值的异或和为 `0`, 第 8 号单元同样满足该平衡性质; 其原因可由两个中间变量 $u=S(X_0[1])$ 与 $v=S(X_0[30])$ 说明: 第 4 至 7 位遍历全部取值时, $u$ 在两半中均取遍 `0` 至 `F`; 第 120 位固定时, $v$ 保持恒定.

![第五轮状态上, 位置 2 和 8 均为平衡位置](MTIMAnalysisOnuLBC/fig-grid-integral.svg)

$$\bigoplus_{x\in\{0,1\}^5} X_5(P(x),\mathbf{k})[b]=\mathtt{0},\; b\in\{2,8\}$$

按第 120 位取 `0` 或 `1` 将明文集合划分为两个子集: 第 120 位所在的第 30 号单元在每个子集内保持固定, 经第 1 轮 S 盒得到的 $v$ 因而恒定; 第 4 至 7 位恰好完整覆盖第 1 号单元, 而轮密钥异或与 S 盒变换仅改变取值顺序, 故 $u$ 在每个子集内均取遍 `0` 至 `F`.

| 第 5 轮 S 盒输出性质 | 第 2 号单元的来源 | 第 8 号单元的来源 | 32 个取值的抵消机制 |
| --- | --- | --- | --- |
| 仅依赖 $u\oplus v$ | 第 0, 15 号 | 第 29, 22 号 | 两半取值集合相同, 顺序可不同, 可成对抵消. |
| 固定 $v$ 后为 $u$ 的置换 | 第 25 号 | 第 7 号 | 每半均遍历 `0` 至 `F`, 异或和各自为 `0`. |

考察表中第 2 号单元对应的列: 第 5 轮计算需使用第 0, 15, 25 号 S 盒输出. 向前追溯前两项可知, 第 1 轮结束时仅有第 4 与第 7 号单元随明文变化; 列混合已将 $u$ 与 $v$ 进行异或组合, 尽管两半中的 $v$ 取值不同, $u\oplus v$ 在两半内均取遍 `0` 至 `F`, 因而两半输出可逐一配对抵消.

第 25 号单元则在固定 $v$ 后仅存在单一传播路径使 $u$ 到达该处, 即由第 1 轮第 6 号单元经第 25, 3 号单元传至第 4 轮第 25 号单元; 沿途经过 S 盒与固定值异或均保持双射, 16 个取值完整保留, 故每一半的异或和均为 `0`. 第 8 号单元涉及的三个输出项同样归入上述两类.

第 5 轮的轮常数与轮密钥在 32 个明文中各重复出现 32 次, 异或后同样抵消; 使用候选密钥逆推后, 若所得异或和非零, 则淘汰该候选密钥.

本文搜索并复核了 128 种此类组合, 覆盖全部 32 个位置; 对于图中实例, 更换其余 123 位的固定值后, 下一组明文仍满足零和性质. 以下进一步评估仅利用第 2 号位置逐组筛选所能提取的主密钥信息量.

### 多位置联合与七轮恢复

以 7 轮 uLBC-128 为例, 前 5 轮采用上述积分区分器; 对每组 32 个密文由密文侧逆向推导 2 轮, 并仅考察第 2 号单元.

<div class="ulbc-meet" style="--meet-pt:1.35em">

<span>32 个明文</span><span class="ulbc-toward ulbc-fwd"><span style="position:absolute;left:50%;top:-1.45em;transform:translateX(-50%);font-size:.82em;white-space:nowrap">正向 5 轮</span><span class="ulbc-toward-line"></span></span><span class="ulbc-match"><i>$X_5[2]$</i> 的异或和为 `0`</span><span class="ulbc-toward ulbc-bwd"><span style="position:absolute;left:50%;top:-1.45em;transform:translateX(-50%);font-size:.82em;white-space:nowrap">逆向 2 轮</span><span class="ulbc-toward-line" style="transform:scaleX(-1)"></span></span><span>32 个密文</span>

</div>

逆向推导至该位置涉及 24 位独立密钥信息, 对应结构核维度为 8, 每个陪集包含 256 个等价密钥赋值; 每个陪集选取一个代表进行计算, 共需尝试 65,536 个代表.

$$2^{24}\,/\,2^8 = 2^{16} = 65{,}536$$

| 检验进度 | 剩余代表数 (实测) |
| --- | --- |
| 检验前 | 65,536 |
| 第 1 组后 | 3,962 |
| 第 2 组后 | 272 |
| 第 3 组后 | 18 |
| 第 4 组起 | <span class="ulbc-res">1</span> |

实验结果显示, 第一组密文筛选后, 有 3,962 个代表使第 2 号单元的异或和为 `0`; 更换明文中其余 123 位的固定值并执行第二组筛选后, 代表数降至 272 个; 至第 4 组筛选时仅余一个代表, 且该代表顺利通过后续 4 组检验.

该代表所承载的密钥信息可由轮密钥与主密钥之间的线性关系刻画: 选定一个代表即确定主密钥的 16 个独立线性组合的取值, 将每个取值写成一条方程, 共得到 16 条独立线性方程.

同一组密文还可用于检验第 8 号单元, 因此可进一步考察两处平衡位置所提供信息的融合方式.

| 平衡位置 | 第 7 轮分别用到的主密钥单元 | 第 6 轮用到的主密钥异或和 | 独立方程 |
| --- | --- | --- | --- |
| <span class="ulbc-match">2 号</span> | $K[3],\quad K[8],\quad \underline{K[22]}$ | $K[0]\oplus K[23]\oplus K[30]$ | 16 条 |
| <span class="ulbc-match">8 号</span> | $K[12],\quad K[13],\quad K[25]$ | $K[19]\oplus \underline{K[22]}\oplus K[29]$ | 16 条 |

检验第 2 号单元所用的密文集合可直接复用于第 8 号单元; 沿两个位置分别逆向推导, 再依据密钥编排关系映射至相应主密钥单元, 即得表中结果. 每行涉及 6 个半字节, 其中第 7 轮的三个半字节需分别确定, 第 6 轮的三个半字节仅需确定其异或和, 因此每行需枚举 4 个半字节, 即 16 位密钥信息.

考察表中两处带下划线的第 22 号单元: 检验第 2 号单元时该单元被单独使用, 而检验第 8 号单元时它与第 19, 29 号单元共同异或; 在已知第 22 号单元的条件下, 该异或和仍能确定第 19 与第 29 号单元的异或结果, 因而贡献 4 位新的独立信息. 两行对应的方程联立后, 系数矩阵的秩为 32.

为同时利用两处平衡位置的信息, 可采用左侧所示的联合匹配策略: 从两侧各取一个候选组成候选对, 仅当两处异或和均为 `0` 时保留该组合. 每侧各有 2 的 16 次方个候选, 组合后总计 2 的 32 次方对.

<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px 36px;align-items:center;margin:14px 0">

<div style="min-width:0">

**联合匹配**

<div class="ulbc-flow" style="display:flex;flex-direction:column;align-items:center;text-align:center;margin:8px 0">

<span class="ulbc-branches"><span><span class="ulbc-match">2 号</span> <i>$2^{16}$</i> 个候选</span><span><span class="ulbc-match">8 号</span> <i>$2^{16}$</i> 个候选</span></span>

<div class="ulbc-join"></div>

枚举两个位置的全部候选组合

<div class="ulbc-down"></div>

两处异或和均为 `0` 时保留

枚举代表数 $2^{16}\times 2^{16}=2^{32}$

</div>

</div>

<div style="min-width:0">

**分别筛选**

<div class="ulbc-flow" style="display:flex;flex-direction:column;align-items:center;text-align:center;margin:8px 0">

<span class="ulbc-branches"><span><span class="ulbc-match">2 号</span> <i>$2^{16}$</i> 个候选</span><span><span class="ulbc-match">8 号</span> <i>$2^{16}$</i> 个候选</span></span>

<div style="display:grid;grid-template-columns:1fr 1fr;justify-items:center;width:100%"><span class="ulbc-down"></span><span class="ulbc-down"></span></div>

<span class="ulbc-branches"><span>检验第 2 号单元的零和</span><span>检验第 8 号单元的零和</span></span>

<div class="ulbc-join"></div>

联立剩余候选的密钥方程

枚举代表数 <span class="ulbc-res"><i>$2^{16}+2^{16}=2^{17}$</i></span>

</div>

</div>

</div>

若第 2 号单元的某个候选所对应异或和非零, 该结果仅取决于第 2 号候选本身, 与第 8 号候选无关; 因而单次第 2 号检验即可排除与其配对的所有 65,536 个组合.

因此右侧方案将筛选顺序解耦: 第 2 与第 8 号单元分别独立筛选, 最后联立两组剩余候选所给出的密钥方程, 使枚举代表数由相乘关系转为相加关系, 总计 2 的 17 次方. 在此基础上, 可进一步引入更多平衡位置以降低主密钥剩余自由度.

两种策略最终保留的候选组合完全相同, 但需枚举的代表数相差 $2^{15}$ 倍.

利用第 2 与第 8 号单元已获得 32 条独立方程; 在此基础上, 针对 7 轮 uLBC-128 进一步选取图中以绿色斜条纹标示的 5 个平衡位置, 并为每个位置分别配置一个积分区分器.

<div class="ulbc-fig">

![在 2, 8 号的基础上, 增加 0, 1, 3, 9, 14 号平衡位置](MTIMAnalysisOnuLBC/fig-grid-combined.svg)

<div style="display:flex;flex-wrap:wrap;justify-content:center;gap:4px 18px;margin-top:4px"><span style="display:inline-flex;align-items:center;gap:6px;font-size:.85em"><i class="ulbc-match" style="display:inline-block;width:13px;height:13px;background:currentColor"></i>保留第 2, 8 号</span><span style="display:inline-flex;align-items:center;gap:6px;font-size:.85em"><i class="ulbc-sw-added" style="display:inline-block;width:13px;height:13px"></i>新增第 0, 1, 3, 9, 14 号</span></div>

</div>

7 个位置分别执行筛选时, 每个位置需尝试 65,536 个陪集代表, 合计 458,752 个.

从每个位置各取一个通过筛选的候选, 即可得到关于同一主密钥的 7 组方程; 每组包含 16 条, 合计 112 条. 为检验方程之间的约束相关性, 对所选 7 个位置执行消元, 结果表明 112 条方程全部独立.

由此, 128 位主密钥仅余 16 个自由变量; 对每个相容的候选组合, 最终需检验 65,536 个主密钥候选. 下文进一步核算筛选上述 7 个位置所需的选择明文数量与部分解密次数.

分析时首先确定 7 个位置可共用的选择明文数量, 随后估计每个代表平均需处理的密文数量.

虽然共选取 7 个位置, 但仅需 5 个 cube: 第 2 与第 8 号单元共用同一 cube, 第 3 与第 9 号单元同样可共用, 第 0, 1, 14 号单元则各自使用一个 cube; 因此每组需 5 × 32, 即 160 个选择明文. 更换不同的固定比特并重复 8 组后, 筛选阶段共需 1,280 个明文.

$$T_{\rm online}\approx7\times 2^{16}\times32\sum_{j=0}^{7}2^{-4j}$$

考察上式中各项含义: 系数 7 表示位置数量, 每个位置包含 2 的 16 次方个陪集代表; 第一组筛选时每个代表均需处理 32 个密文. 后续采用求和形式而非直接乘以 8, 其原因在于每轮筛选均以前一组通过者为输入.

由于仅有通过前一组筛选的代表进入下一轮, 且每次检验 4 位异或和, 在错误候选异或和近似均匀分布的假设下, 首组筛选后约保留 1/16, 更换明文集合再次筛选并按近似独立性估计后, 候选规模进一步缩减至原来的 1/16. 后续各组工作量依次衰减, 总计算时间主要集中于首组筛选.

累加上述部分解密次数约为 2 的 23.9 次方; 对每组相容方程还需执行约 65,000 次试验加密, 其开销远低于前述筛选阶段.

<div class="ulbc-bars" style="max-width:620px;margin:10px auto 14px;--cols:170px 1fr 62px">

<span>七轮 uLBC-128 的时间复杂度</span>

<span>穷举</span><span class="ulbc-bartrack"><i style="width:100%"></i></span><span><i>$2^{128}$</i></span>

<span>部分匹配</span><span class="ulbc-bartrack"><i style="width:90.625%"></i></span><span><i>$2^{116}$</i></span>

<span>单区分器 DS-MITM</span><span class="ulbc-bartrack"><i style="width:52.344%"></i></span><span><i>$2^{67}$</i></span>

<span>四单元积分联合匹配</span><span class="ulbc-bartrack"><i style="width:53.125%"></i></span><span><i>$2^{68}$</i></span>

<span>七位置分别筛选</span><span class="ulbc-bartrack"><i class="ulbc-res" style="background:currentColor;width:18.672%"></i></span><span class="ulbc-res"><i>$2^{23.90}$</i></span>

</div>

图中按时间指数对比了多种 7 轮攻击方案: 四单元联合匹配的主要开销集中于检验剩余 68 位密钥, 而选取 7 个位置分别筛选后, 主要时间开销转移至筛选阶段.

实验以未知的 128 位主密钥为起点, 平均执行约 15,660,000 次部分解密; 连同最终试验加密, 恢复完整主密钥的平均耗时为 8.255 秒.

上述估算采取了较为保守的口径: 若将组数调整为 5 组并合并组间重叠明文, 选择明文数量可进一步降低至 600 个.

### 九轮估计与区分器递推

前述 7 轮密钥恢复已通过实验验证; 将密文侧逆推轮数增加 2 轮后, 攻击代价的变化可通过 9 轮配置的理论估计加以分析.

<div class="ulbc-roundsplit" style="margin:12px 0 16px;--cols1:5fr 4fr;--cols2:4fr 2fr 3fr">

<span class="ulbc-fwd">五轮积分区分器</span><span class="ulbc-bwd">四轮密文侧扩展</span>

<span>遍历明文第 0, 100, 101, 102, 103 位</span><span class="ulbc-match"><i>$X_5[6]$</i> 的异或和为 `0`</span><span>每组 32 个密文</span>

</div>

| 阶段 | 计算依据 | 规模估计 |
| --- | --- | --- |
| 枚举尾部密钥 | 逆推 6 号单元, 尾部秩 112, 结构核维数 0 | $2^{112}$ 个候选 |
| 确定组数 | 每组约过滤 4 bit, 额外检验 4 组 | $112/4+4=32$ 组 |
| 准备明文 | 每组遍历 5 bit, 组间更换其余位的固定值 | **32 × 32 = 1,024** 个明文 |
| 检验主密钥 | 每个通过筛选的候选剩余 16 bit 待定 | $2^{128-112}=2^{16}$ 把主密钥 |

该配置仍采用 5 轮积分区分器, 但更换一组活动位并仅考察第 6 号单元. 此前需联立 7 个位置的方程才能获得 112 位独立信息; 现将密文侧逆推 4 轮后, 仅单个位置便涉及 112 位独立密钥信息, 且结构核维数为 0, 因而这 112 位需同时枚举.

每组检验一个半字节; 在错误候选异或和近似均匀且各组近似独立的假设下, 完成 28 组筛选后平均剩余一个错误候选, 再增加 4 组后预期误报数降至 2 的负 16 次方. 总计 32 组, 每组 32 个明文, 共需 1,024 个明文.

计算量仅乘以 32 的原因在于: 仅首组需检验全部候选, 后续每组候选规模约为前一组的 1/16, 因而以首组开销作为主导项, 约为 2 的 117 次方; 最终补全剩余 16 位密钥的开销则显著较低.

上述 9 轮配置采用 5 轮区分器; 若进一步延长区分器轮数, 则可相应减少密文侧扩展轮数.

沿线性层由原活跃位置反向追踪, 可确定延长一轮后需遍历的 <span class="ulbc-fwd">输入单元</span>.

<div style="display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:8px 6px;margin:14px 0">

<div class="ulbc-lift-item">

**五轮**

![五轮输入遍历 0, 15 号单元](MTIMAnalysisOnuLBC/fig-grid-lift-5.svg)

2 个单元, $2^8$ 个明文

</div>

<p class="ulbc-res" style="margin:0;font-size:20px">→</p>

<div class="ulbc-lift-item">

**六轮**

![六轮输入遍历 6 个单元](MTIMAnalysisOnuLBC/fig-grid-lift-6.svg)

6 个单元, $2^{24}$ 个明文

</div>

<p class="ulbc-res" style="margin:0;font-size:20px">→</p>

<div class="ulbc-lift-item">

**七轮**

![七轮输入遍历 14 个单元](MTIMAnalysisOnuLBC/fig-grid-lift-7.svg)

14 个单元, $2^{56}$ 个明文

</div>

<p class="ulbc-res" style="margin:0;font-size:20px">→</p>

<div class="ulbc-lift-item">

**八轮**

![八轮输入仅固定 5, 6, 12, 15 号单元](MTIMAnalysisOnuLBC/fig-grid-lift-8.svg)

28 个单元, $2^{112}$ 个明文

</div>

</div>

以左侧图为例, 若完整遍历第 0 与第 15 号两个单元, 则经 5 轮加密后, 第 4 至 7 号以及第 12 至 15 号单元均满足平衡性质.

在区分器前端增加 1 轮并沿线性层反向追溯, 上述两个输出位置共对应 6 个输入单元. 遍历这 6 个输入单元后, 首轮输出可划分为若干组; 每组内第 0 与第 15 号单元遍历全部组合, 其余位置保持固定, 恰好满足原区分器的输入条件. 各组再经 5 轮加密后异或和均为 `0`, 合并后的总异或和同样为 `0`.

新增轮次的输出可划分为若干组, 每组均满足原区分器的输入条件.<br>各组异或和均为 `0`, 合并后 <span class="ulbc-match">第 4–7, 12–15 号输出单元</span>仍保持平衡.

迭代上述构造过程即可得到 8 轮积分区分器; 对 uLBC-384t, 再结合密文侧 4 轮逆向扩展, 即构成 12 轮攻击配置.

### 三个版本的缩减轮攻击结果

下表汇总三个版本的理论估计结果; 前文完成完整主密钥恢复实验的配置为 7 轮 uLBC-128.

| 版本 | DS-MITM | 积分 MITM | 积分划分 | 积分数据量 (CP) |
| --- | --- | --- | --- | --- |
| uLBC-128 | 8 轮, $2^{114.3}$ | 9 轮, $2^{76}$ | 6 + 3 | $17\times 2^{21}$ |
| uLBC-256 | 9 轮, $2^{254.3}$ | 9 轮, $2^{149}$ | 5 + 4 | 1,280 |
| uLBC-384t | 10 轮, $2^{382.3}$ | 12 轮, $2^{256}$ | 8 + 4 | $40\times 2^{112}$ |

以表中最后一行 uLBC-384t 为例, 将全部 384 位均视为未知量时, 后 4 轮的尾部约束秩为 144; 叠加每组明文数量对应的指数 112, 首组部分解密的时间指数即为 256. 该配置共需 40 组数据, 数据复杂度较高.

以表中第 1 行 uLBC-128 为例, 同样针对 9 轮分析, 前述 5 + 4 划分仅需 1,024 个明文, 估计时间为 2 的 117 次方; 此处改用 6 + 3 划分, 其中 6 轮区分器完整遍历 5 个单元, 另一个单元仅遍历 1 位, 每组共含 21 个活跃位. 该方案数据量有所增加, 但密文侧扩展减少 1 轮, 估计时间降至 2 的 76 次方.

对于 uLBC-256, 两种方法均达到 9 轮, 时间指数由 254.3 降至 149.

## 总结

综上所述, 单个平衡位置能够确定的密钥信息量有限, 而不同位置所给出的密钥方程可相互补充. 本文首先利用矩阵秩精确计算各位置的独立密钥信息量, 继而通过结构核约简与前缀提前筛选降低重复计算; 在此基础上构造 8 轮积分区分器, 并将其应用于 uLBC-384t 的 12 轮理论分析. 针对 7 轮 uLBC-128, 通过分别筛选 7 个平衡位置并对所得方程联立求解, 可在约 2 的 23.9 次方的时间复杂度下恢复完整 128 位主密钥.
