---
title: "A Ghost in the Fuse Box: Volatile Core Unlocking on Pascal GPUs via Row 0/1 Zero-Sense"
updated: 2027-01-02 17:28:22
date: 2027-01-02 13:40:11
description: "A volatile, fuse-preserving path to enable fused-off SM, TPC, GPC and NVENC units on Pascal GPUs, combining VBIOS DEVINIT payloads on the VDE Falcon with a Row 0/1 zero-sense sequence that clears the fuse latch derived from SW_OVERRIDE_FUSE, with results on GTX 1060 3GB, GTX 1070, GTX 1080 Ti and Quadro P4000 cards."
tags:
  - 网络安全
  - 技术
---

**Abstract.** NVIDIA sells the same Pascal GPU die at several price points by disabling blocks with one-time fuses—binning. At power-on, the card reads them into volatile registers that tell the driver how many streaming multiprocessors (SMs) it has. We show these blocks can be restored in software, from a rooted host, with no fuse burn, VBIOS flash, or hardware change. Two obstacles stand in the way. Host software cannot write the registers that enable blocks, and even with access the card refuses overrides: a separate factory-burnt fuse marks them locked. A modified VBIOS startup script clears the first by running on the Falcon processor at high privilege; "Row 0/1 zero-sense" clears the second by making the card read the lock fuse as unburnt, so the writes take effect. On a GTX 1060 3GB the card runs 9→10 SMs with 9.5–11.5% faster compute, and a retail GTX 1070 reaches 20 SMs (+42.8% FP32 over the 15-SM reference). Two reports lift the GTX 1080 Ti 28→30 SMs (+3.0–7.1%), and a Quadro P4000 reaches 20 SMs plus a second NVENC (+22.7% FP32, ~50% multi-stream encode). Our local GTX 1070 re-enumerates all 20 SMs but fails on the extra block, which is physically defective despite zero defect fuses. All changes are volatile and revert on reset; diagnostics and evidence are integrated into `nv-uefi-unlocker`.

<!-- more -->

<style>
.post-content table { display: block; overflow-x: auto; }
@media print {
  .post-content img { color-scheme: light; }
  .post .post-content table { display: table; width: 100%; overflow: visible; font-size: 11px; }
  .post .post-content table thead { display: table-header-group; }
  .post .post-content table tr { break-inside: avoid; }
  .post .post-content table th, .post .post-content table td { min-width: 0; padding: 4px 6px; word-break: normal; overflow-wrap: break-word; }
  .post .post-content table code { font-size: 10px; overflow-wrap: break-word; }
}
</style>

## Background

Pascal GPUs span gaming GeForce cards, workstation Quadro cards and professional compute parts, all built from a small set of dies: GP102, GP104, GP106, GP107, GP100 and GV100. NVIDIA bins each die by disabling GPC, TPC or SM units, L2 slices and engines such as NVENC. GP104 therefore appears at 20/20 SMs in the GTX 1080 and 15/20 in the GTX 1070, while its GP104GL variant ships at 14/20 plus an NVENC cut in the Quadro P4000. GP106 ships at 9/10 in the GTX 1060 3GB and GP107 at 3/6 in the Quadro P600. GP102 appears at 28/30 in the GTX 1080 Ti, GP100 at 48/60 SMs in the PH402, and GV100 at 80/84 SMs in the TITAN V and V100. A Pascal GPU is organized as graphics processing clusters (GPCs), which contain texture processing clusters (TPCs) and the SMs below them. On GP104, GP106 and GP102 each TPC holds one SM, while on GP100 and GV100 it holds two.

![Pascal security model: PLM access wall, volatile fuse shadows, and boot trust chain.](AGhostInTheFuseBox/fig-security-model.svg)

Pascal's boot sequence determines where fuse values are read, which firmware can change them, and when the host driver enters. Board firmware runs the 256 KiB VBIOS at power-on: the PMU (power management unit) starts, and the VDE Falcon executes DEVINIT, a signed startup script that brings up the card and sets a completion flag. When the OS initializes the card and that flag is clear, the kernel resource manager (RM) reads the VBIOS (optionally from a volatile `vbios=` registry key), runs DEVINIT on the VDE Falcon, and loads SEC2; when the flag is already set, RM skips DEVINIT. SEC2/ACR then load the scheduler firmware (FECS, GPCS and one GPCCS per GPC) onto their Falcons, each verified by its boot ROM. FECS then waits for every GPC's GPCCS to report through its mailbox. DEVINIT therefore runs either at board power-on or, after a reset clears the flag, inside RM initialization before the scheduler Falcons start.

Register access is governed by four privilege levels: L0 is the host CPU, L1 unused, L2 is low-security (LS) and L3 is high-security (HS). Protected blocks carry a privilege-level mask (PLM) whose read and write bits admit L0–L2 only; L3/HS is not represented in the mask and bypasses it. A stock host therefore cannot write the override switch, the PLM registers, the fuse data register or the FECS override block, and protected reads return poison values. The PMU runs in HS with lockdown.

Fuses and shadows are two layers with different mutability. OTP fuses are one-time programmable; at power-on the fuse controller senses them into volatile OPT shadow registers and internal latches, so the shadows are ordinary memory to a sufficiently privileged writer while the OTP stays untouched. Row 0, backed by redundant Row 1, contains `SW_OVERRIDE_FUSE`, which is burnt on production cards; the vendor header says a burnt fuse prevents software overrides. The sensed bit feeds an internal fuse latch rather than a writable shadow. A sufficiently privileged writer can raise the software override switch `EN_SW_OVERRIDE`, but while the fuse latch is closed, OPT shadow writes are ignored. Topology fuses come in four kinds: the SKU cut (`OPT_*_DISABLE`), a wafer-test mirror (`OPT_*_DISABLE_CP`), a defect marker (`OPT_*_DEFECTIVE`) and a read-only composite status (`STATUS_OPT_*`). Appendix A gives the addresses, masks and observed values.

## Related Work

Jon Pry's *A Canary in the Crypto Mine* (June 2026) is the closest precedent in threat model and goal<sup><a href="#ref-1">[1]</a></sup>. The CMP 170HX uses the A100 die but is fuse-crippled on SM rate (1/32), HBM capacity (10 of 80 GB) and PCIe generation (Gen1 of Gen4). Pry defeats all three from a rooted host with no signing key, debug fuse or physical access by corrupting a stack canary in signed HS Falcon microcode. Its framing is useful here: a fuse read by firmware is a weaker boundary than one that physically gates a datapath, and high-privilege execution is the pivot. The effectiveness of fuse-based restrictions depends on their implementation. Previous studies have reported varying degrees of success in overcoming these restrictions, with some requiring hardware modifications and others remaining unresolved. An earlier application-layer study of the same card<sup><a href="#ref-3">[3]</a></sup> documents CUDA-level workarounds, not a fuse-level route.

We share the owner-facing question but take a different route and target consumer Pascal (GP104, GP106, GP102) on SM, topology and engine count, with the Quadro OpenGL pipeline as a secondary axis. Rather than a memory-safety bug in signed firmware, we use the signed VBIOS startup script, which already runs at high privilege on the VDE Falcon, and exploit a state-machine weakness in fuse sensing. Pascal adds a hazard absent from the 170HX axes: a fused-off unit may be physically defective even when the defect fuses are clear.

`nv-uefi-unlocker`<sup><a href="#ref-2">[2]</a></sup> grounds the work and hosts its diagnostics, fuse catalog, status matrix, payload and VBIOS utilities, and evidence bundles. Register definitions and implementation details come from the 2022 leak of the NVIDIA 515.50 driver source tree, cited as static evidence rather than official documentation<sup><a href="#ref-4">[4]</a></sup>. Live behavior was measured on 580-series Linux drivers and the Windows 11 531.30 driver; earlier notes on this blog cover related ground<sup><a href="#ref-5">[5]</a></sup>. The text distinguishes measured results from static evidence, inference and untested ground.

## Contributions

In this article we describe a volatile way to turn on fused-off SM, TPC and GPC units, and one fused-off NVENC, on Pascal cards without burning fuses or flashing the VBIOS. The signed VBIOS startup script on the VDE Falcon already runs with enough privilege to reach the fuse-control registers, and a Row 0/1 zero-sense clears the fuse latch derived from `SW_OVERRIDE_FUSE` so OPT shadow writes take effect. We walk through what happens on GP104, GP106 and GP102. A GTX 1060 goes from 9 to 10 SMs; a retail GTX 1070 reaches 20 SMs and a Quadro P4000 reaches 20 SMs plus its second NVENC; two GTX 1080 Ti reports reach 30 SMs. Another GTX 1070 re-enumerates four GPCs but fails on a defective one the defect fuses do not mark. We then cover the limits, the Quadro OpenGL pipeline override, and the read-only cards that remain locked. Diagnostics and evidence live in `nv-uefi-unlocker`.

## Methods

Moving from a stock card to an enabled unit requires clearing two barriers and one non-cryptographic check. The first is write access: the host runs at a privilege level from which the relevant registers refuse writes. The second is the override permit: even with access, OPT shadow writes stick only when the fuse latch is clear, and a burnt `SW_OVERRIDE_FUSE` keeps that latch closed. The third constraint is silicon health, because re-enumerating a GPC whose GPCCS cannot run turns a silent cut into a visible defect. The subsections that follow take the barriers in turn; the operational recipe and raw readbacks live in `nv-uefi-unlocker`.

![Three conditions to enable a fused-off Pascal unit: PLM access, the fuse latch, and GPCCS health.](AGhostInTheFuseBox/fig-two-gates.svg)

**Attack model.** The actor is the machine's root user with physical possession of the card. The goal is to enable fused-off units on that card without persistent modification. We assume the actor can map the PCIe BARs and issue reads and writes to them, bind and unbind the stock driver, trigger PCIe bus resets, and power-cycle the host. The PLM returns poison on protected reads and refuses host writes until the first barrier is cleared. The actor can also supply a volatile VBIOS image through the driver registry on Linux or run a host-side PMU register script on Windows. We do not assume a signing key, debug fuse, soldering, VBIOS flash, OTP write or any persistent firmware change. Every state change described in this article disappears on a cold boot or fundamental reset. The target is a card the actor already owns, not a remote or multi-tenant attack, and the work neither bypasses third-party protections nor changes the PCI device identity.

### Privilege Escalation

The privilege gate is opened by modifying DEVINIT, the script the VDE Falcon executes during VBIOS POST. Its body is authenticated by a 48-byte trailer holding two values (H0 and H1, with H1 repeated) that the hardware derives from the body; the derivation is not reversed, so an edited body cannot pass validation as-is. We obtain those values from the hardware itself, without touching flash, in two passes. First we build an oracle image: patch the body, keep the stock trailer, and inject it through the volatile `vbios=` key of `/proc/driver/nvidia/registry`. The next driver initialization rejects it as invalid, but the hardware has already computed the two values the trailer checks (H0 and H1) and written them into PMU data memory. The PMU's Falcon data port stays mapped in BAR0 and remains readable from host L0 even when the PMU is halted. We read H0 and H1 through that port, rebuild the trailer and repair the ROM checksum, and inject the rebuilt final image the same way. The final image passes validation, and its payload runs. Validation order differs by VBIOS: on the GTX 1070 the oracle payload runs before validation fails, while on the P4000 and GP106 validation rejects the oracle image before the payload runs; H0 and H1 appear either way. Each body change needs a fresh capture, and the registry key's size limit forces truncation of a full P4000 image.

Inside the modified DEVINIT, the payload runs from two hooks. The first sits at the script entry and runs before the stock DEVINIT code; the second runs after it and enables the FECS override block used by the Quadro pipeline experiment. The payload builder restricts patches to regions verified safe to overwrite, because the zero-filled stretches of DEVINIT hold inline data rather than free space.

These hooks establish the privilege claim. On the VDE Falcon the payload can change the FECS PLM and write `EN_SW_OVERRIDE`, registers that host L0 cannot write. Its effective privilege is therefore at least L3/HS; the inference is behavioral, because the Falcon's exact internal privilege level was not read back.

Where the registry key is unavailable, as on Windows, the same patched image can be applied without changing the driver. A host-side script follows nouveau's `gm200_devinit_post`: after a fundamental bus reset it uploads and runs the patched DEVINIT image on the PMU by hand, and the stock NVIDIA driver then binds. This bypasses RM's normal DEVINIT step; the early payload performs zero-sense before the stock DEVINIT code runs. The bus reset is required: without it the PMU skipped the script even when `PTOP_SCRATCH1` bit 1 had been cleared first.

![Boot chain and oracle loop: DEVINIT injection through the volatile vbios= key and trailer rebuild.](AGhostInTheFuseBox/fig-boot-oracle.svg)

### Row 0/1 Zero-Sense

The permission gate is defeated by Row 0/1 zero-sense. Three pieces of state control whether an OPT shadow can be written. `SW_OVERRIDE_FUSE` is the fuse in OTP Row 0; at power-on the fuse controller senses it into an internal fuse latch. `EN_SW_OVERRIDE` is the software-writable override switch, and `OPT_GPC_DISABLE` is the OPT shadow that cuts off a GPC, with `STATUS_OPT_GPC` reporting the resulting state. A write to `OPT_GPC_DISABLE` takes effect only when the fuse latch is clear and `EN_SW_OVERRIDE` is raised. On production cards `SW_OVERRIDE_FUSE` is burnt, so the latch starts closed. We confirmed on the GTX 1070 that raising `EN_SW_OVERRIDE` and writing `OPT_GPC_DISABLE` directly does not take effect.

Row 0/1 zero-sense exploits the moment between power-down and re-sense: the fuse latch has no direct register write, so a fresh sense is the way to clear it without touching OTP. With the override switch cleared, the payload snapshots the eight Row 0/1 shadows, powers down the fuse macro, and issues a Row 0/1 sense while the macro is off. Row 0/1 then read as zero, so the eight derived shadows become zero and the fuse latch behind `SW_OVERRIDE_FUSE` clears, while every other fuse row stays untouched. The payload clears the command and power-down bits, raises `EN_SW_OVERRIDE`, writes the target OPT shadow and its `_CP` mirror where present, verifies the status change, restores the eight shadows and leaves the override switch set until reset. The readbacks confirm the zero state; in the 1070 test-write run that restored its target shadow, a full 703-register dump differs from baseline only in the override switch. The sequence runs either inside the early DEVINIT payload, as on the GTX 1070, GTX 1060 and Quadro P4000, or from host L0 once the payload has relaxed the control PLM, as the GTX 1080 Ti reporter did. Appendix C lists the measured signatures; the sequence and delays live in `nv-uefi-unlocker`.

![Fuse, fuse latch and override switch relationships, Row 0/1 zero-sense timing, and the resulting single-cell fuse dump difference.](AGhostInTheFuseBox/fig-zero-sense.svg)

When the target shadow is written by the early DEVINIT hook, the stock DEVINIT code runs after it in the same pass and enumerates the updated topology. When the shadow is written after DEVINIT has already completed, as from host L0, the card needs a fresh DEVINIT, because RM skips the script while the completion flag is set. To force a fresh DEVINIT without losing the override state, we use one of two resets. The XVE PCI configuration block has a software-reset bit: we assert and release it through PCI configuration, which resets the function while leaving the override switch and OPT shadows intact. Alternatively, we clear the XVE control that promotes a hot reset to a fundamental reset, pulse a secondary bus reset (SBR) from the root port, and restore the GPU's saved PCI configuration; the override switch and OPT shadows also survive this hot-only SBR. Both resets clear the DEVINIT completion flag, so the next driver initialization runs DEVINIT and enumerates the updated topology.

A shadow change is still not a successful unlock. After the fresh DEVINIT, as RM initialization starts SEC2/ACR and the scheduler Falcons, the tool polls each enabled GPC's GPCCS. While FECS is still waiting, a healthy GPCCS reaches the waiting state and holds the expected mailbox pattern; a halted GPCCS raises a missing-instruction exception and leaves its mailbox empty. FECS consumes the pattern from a healthy GPCCS, so the mailbox reads zero after a successful start. With every enabled GPCCS past this handshake, driver initialization completes and the stock driver binds the card.

### Deployment

The work has been applied to `nv-uefi-unlocker`. Release v2.3.0-rc8 ships the Pascal read-only scan in `ssdiag` and `diag-unlock.py` for GP100 through GP108, the fuse catalog, the GPC-by-TPC status matrix with defect and wafer-test annotations, and the status-aware enumeration count. The project also hosts the evidence bundles cited here and the research scripts used in this work.

## Evaluation

The evaluation draws on local measurements, the project's evidence archive, and community reports for the GTX 1070, GTX 1080 Ti and Quadro P4000. Table 1 summarizes the platforms; platform details are in Appendix B.

**Table 1.** Evaluated platforms and outcomes.

| Platform | Chip | Outcome | Evidence |
| :--- | :--- | :--- | :--- |
| GTX 1070 (Gigabyte) | GP104 | Topology re-enumerated to 4 GPC / 20 TPC; GPC2's GPCCS is defective, so driver initialization fails | [PR #588](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/588) |
| GTX 1070 (ASUS Strix) | GP104 | 15 → 20 SM unlocked; FP32 +42.8% vs 15-SM reference | [PR #630](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/630) |
| GTX 1060 3GB | GP106 | 9 → 10 SM unlocked; +9.5–11.5% compute | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| GTX 1080 Ti (EVGA K\|NGP\|N) | GP102 | 28 → 30 SM and Quadro pipelines; FP32 +5.96% | [issue #578](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/578) |
| GTX 1080 Ti (EVGA SC2 HYBRID) | GP102 | 28 → 30 SM; Time Spy +3.0%, FP32 +7.1% | [PR #665](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/665) |
| Quadro P4000 | GP104GL | 14 → 20 SM and 1 → 2 NVENC; FP32 +22.7%, multi-stream encode ~+50% | [PR #674](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/674) |
| Quadro P600 / GTX 1080 | GP107 / GP104 | 3 of 6 SM / full 20 SM; read-only | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |

### GTX 1070 (GP104)

In PR #630, Muskwak reports a retail ASUS Strix GTX 1070 reaching 20 of 20 TPCs and 20 SMs. FP32 measures 9.28 TFLOPS against a 6.5 TFLOPS 15-SM reference (+42.8%), and DP4A reaches 36.12 TOPS against a derived 25.9 TOPS reference (+40%).

The local Gigabyte card is the control case that separates the barriers from silicon health. Stock, it has three active GPCs and 15 SMs. With the OPT disable shadows cleared, a fresh DEVINIT enumerates four GPCs and 20 TPCs, but driver initialization fails with an RM initialization error.

Reading the GPC state explains the failure. The three healthy GPCs initialize normally; GPC2's GPCCS halts on a corrupt instruction fetch and never reports to FECS. GPC2 is therefore physically defective even though every defect fuse reads zero; Appendix C records the signals.

**Table 2.** Reset behavior on the GTX 1070.

| Reset action | Preserves override and shadows | Forces fresh DEVINIT | Measured outcome |
| :--- | :--- | :--- | :--- |
| Topology ring (PRI) re-enumeration | yes | no | topology unchanged |
| Graphics engine (PGRAPH) reset | yes | no | topology unchanged |
| XVE software reset | yes | yes | full 4-GPC re-enumeration, then the same GPC2 halt |
| Hot-only SBR | yes | yes | same failure; PCI config and BAR cleared |
| Default SBR (fundamental) | no, restores OTP | yes | stock 3-GPC driver initialization |
| Cold boot / BMC power cycle | no, restores OTP | yes | factory state |
| XVE GPU reset | not reached | — | host lost; BMC power cycle required |

Table 2 summarizes reset behavior and confirms that the failure is hardware rather than reset depth; no path repairs GPC2.

### GTX 1060 3GB (GP106)

The GTX 1060 3GB provides the first complete unlock. Stock, one TPC is disabled, giving 9 of 10 SMs, and the override switch alone is ignored. Row 0/1 zero-sense clears the TPC disable shadow, and the driver reports 10 of 10 SMs.

Performance was verified under Linux and Windows. Under Linux, FP32 rises from 2146 to 2349 GFLOPS (+9.5%). Under Windows 11 with the stock 531.30 driver, FP32, INT and FP64 rise 10.3%, 10.0% and 11.5%, with memory copy +0.5%.

### GTX 1080 Ti (GP102)

Two independent reports extend the result to GP102. In issue #578, shieryou reports an EVGA GTX 1080 Ti K|NGP|N on Linux reaching 30 of 30 SMs on the first attempt. The card initializes cleanly, and CUDA reports 30 multiprocessors and 2.75 MiB of L2. With the Quadro pipeline override also enabled, a steady-state A/B against stock 28 SM raises FP32 from 13,280.6 to 14,072.0 GFLOPS (+5.96% raw, +6.61% clock-normalized). FP64 rises from 433.1 to 461.5 GFLOPS (+6.56%), while memory copy changes by +0.08%.

PR #665 by KenSoft contributes an independent confirmation obtained entirely under Windows with an unmodified driver. The EVGA GTX 1080 Ti SC2 HYBRID reaches 30 of 30 SMs. Time Spy graphics rises from 10,294 to 10,598 (+3.0%) at stock clocks, or to 10,921 graphics and 11,152 overall (+6.1%) with a +75 core and +400 memory overclock. FP32, FP64 and INT rise 7.1%, 7.1% and 5.7%, memory copy is −0.1%.

![Evaluation summary: per-GPC TPC grids show 28→30 SM in two GTX 1080 Ti reports, a GTX 1070 with a halted GPC2, and 9→10 SM on the GTX 1060.](AGhostInTheFuseBox/fig-results.svg)

### Quadro P4000 (GP104GL)

PR #674 reports a Dell OEM Quadro P4000 reaching 20 of 20 SMs (14→20) and enabling its second hardware NVENC (1→2) on the same boot, using Row 0/1 zero-sense and a two-pass XVE software reset. FP32 rises from 2269.0 to 2783.9 GFLOPS (+22.7% raw, +41.0–43.5% clock-normalized), and multi-stream H.264 and HEVC encode gains reach about 50%. No stability issues appeared in the unlocked configurations.

### Other Surfaces

Beyond topology, the 1070 was tested on L2 expansion, SM issue rate and the driver's Quadro pipeline. Its L2 is already at the GP104 maximum of 2 MiB, and GP104 exposes only disable fuses for its memory partitions and L2 slices, so there is no expansion surface. The leaked driver rejects an SM issue-rate modifier on Pascal, and the double-precision speed fuse affects FP64 only; writing the FECS override selector left FP32 and FP64 unchanged.

The positive secondary result is the driver-specialized Quadro pipeline. With the late payload relaxing the FECS override mask and setting the Quadro feature override, a headless OpenGL 4.6 comparison shows large gains on smoothed-line and two-sided-lighting workloads while flat triangles and wireframe controls stay near or below parity (Table 3). The PCI device ID and renderer string remain stock, so this is a pipeline override rather than a SKU change.

**Table 3.** Quadro OpenGL 4.6 A/B on the GTX 1070 (1920×1080, 10 iterations).

| Workload | Stock (fps) | Override (fps) | Ratio |
| :--- | ---: | ---: | ---: |
| `baseline_flat_tris` (control) | 2178.1 | 2176.4 | 1.00× |
| `smooth_lines_960k` (`GL_LINE_SMOOTH`) | 20.2 | 601.6 | 29.8× |
| `polymode_wire_640k` (control) | 951.3 | 775.4 | 0.82× |
| `twosided_lit_640k` (`GL_LIGHT_MODEL_TWO_SIDE`) | 79.1 | 1684.4 | 21.3× |
| `cad_twosided_smooth_wire` | 15.6 | 419.1 | 26.9× |

### Read-Only Landscape

Read-only scans of the remaining cards show that SKU siblings can differ below the model number (Table 4); none of these has been unlocked, and the GP100 and GV100 entries are community contributions. Cards sold under one SKU can carry different defect masks, as the two P104-100 boards do. Floorsweeping strategy can differ between VBIOS builds of one SKU, as the two GP100 PH402 boards do. The community is actively scanning GP100 and GV100 while remaining read-only.

**Table 4.** Read-only and community landscape as of 2027-01-02.

| Platform | Chip | Active resources | Notes | Source |
| :--- | :--- | :--- | :--- | :--- |
| Quadro P600 | GP107 | 3/6 SM | GPC1 cut; header lacks the fuse-macro power-down field | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| GTX 1080 (2 cards) | GP104 | 20/20 SM | healthy reference; disable, wafer-test and defect fuses clear | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| P104-100 (2 cards) | GP104 | 15/20 SM each | different TPC and sub-unit defect masks; GPC0 reads a poison pattern | [Issue #661](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/661) |
| PH402 SKU 200 | GP100 | 24/30 TPC (48/60 SM) | two VBIOS builds with different floorsweeping; 32 GiB HBM2 | [PR #650](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/650) |
| TITAN V / V100-SXM2 | GV100 | 40/42 TPC (80/84 SM) | 6/8 or 8/8 FBP; 12/16 or 16/16 LTC; 12/16 GiB | [PR #649](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/649), [PR #666](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/666) |

## Potential

With the mechanism and its evidence established, several surfaces remain unexplored. On GP102, the 28→30 SM reports leave the twelfth ROP/L2 slice disabled, so clearing that disable shadow and its mirror would restore the slice and the full L2; this is untried. On GP107 the Quadro P600 disables a whole GPC, but the GP107 header lacks the macro power-down field, so the method must be validated there. Other fused-off engines (NVDEC, display, ECC) should follow the same pattern now demonstrated for NVENC on the P4000; ECC would need broader reinitialization and is untested. None of the community-scanned GP100, GV100 and P104-100 cards in Table 4 has been unlocked.

Three harder directions would change the picture. Repairing or bypassing the damaged GPCCS instruction memory on our local 1070's GPC2, for example by relocating microcode to the intact upper half, could recover 20 SMs on that card, though the fault is a local defect. A pre-unlock health predictor would be more valuable, because the defect fuses miss real failures; exercising a fused-off unit or decoding sub-TPC defect data before enabling it would replace trial and error with a safe transition. The brand and Quadro-identity route, through strap overrides and the OpenGL enable fuse, might remove the last software-visible distinction. It risks failing the SEC2/ACR production checks that validate fuse and identity state at boot. The FECS feature override already captures most of the pipeline benefit without changing device identity. The negative results in Other Surfaces also bound the space: GP104 has no L2 expansion fuse and no general SM issue-rate lock was found.

## Limitations

The central limitation is an incomplete defect record. `OPT_*_DEFECTIVE` is a manufacturing marker, not a health test: our local 1070's GPC2 has corrupt instruction memory while every defect fuse reads zero, and two P104-100 cards of one SKU carry different defect masks. Issue #651 asks for sub-TPC defect decoding, which remains unavailable, and tooling has been adjusted to avoid inferring health from coarse or unknown state. No pre-unlock health test exists; the defenses are the early per-GPCCS check, a known-good reference and rollback.

The evidence base is narrow. The local GTX 1070 and GTX 1060 results rest on one card each; the retail GTX 1070, GTX 1080 Ti and Quadro P4000 results are community reports, each on one card, and the retail 1070 benchmark uses a published 15-SM reference rather than a same-card baseline. The P4000 NVENC result is Linux-only and single-card. The P600, GTX 1080, P104-100, GP100 and GV100 data are read-only scans. Header annotations are also unreliable. Semantic analysis relies on leaked 515.50 source, while live behavior was measured on 580-series Linux drivers and Windows drivers 531.30 and 582.66, whose binaries were examined only statically.

Volatility bounds the result: changes vanish on fundamental reset or cold boot, the eight shadows must be restored after zero-sense, and the override switch must stay set until reset. Mechanisms remain unexplained: the DEVINIT trailer algorithm, the VDE Falcon's exact privilege level, and why a rejected oracle image still writes H0 and H1 into PMU data memory. Safety limits also apply: the fuse-write command is one bit from sense-control and must never be issued, the XVE GPU reset locks the host, and OTP writes, VBIOS flash and brand-strap changes are out of scope.

## Ethics

This was lab work on owned hardware, and every change is volatile. We did not burn OTP fuses, flash a VBIOS, solder the board, extract signing keys or alter device identity; the durable outputs are measurements, tooling and documentation. The repository distributes no firmware images, VBIOS binaries or keys, and tooling defaults to read-only scanning with a hard allowlist around fuse control.

The intervention restores a capability of silicon the owner already holds and improves the owner's experience of hardware they paid for. It enables 9→10 SM with 9.5–11.5% higher compute on the GTX 1060 3GB, 14→20 SM with +22.7% FP32 and a second NVENC on the Quadro P4000, 15→20 SM on a retail GTX 1070, and 28→30 SM with 3.0–7.1% gains on the GTX 1080 Ti in two independent reports. The Quadro pipeline override adds 21–30× on smoothed and two-sided OpenGL paths. Risks are real—a fused-off unit may be defective—so the workflow checks every GPCCS before waiting on the driver, rolls back on failure and writes no persistent state. It bypasses no third-party protection and does not spoof a SKU; it makes the card's existing silicon visible to its owner.

We publish this work in full on the blog, without a pre-publication embargo. As with Pry's work, the plausible durable vendor remedy—an irreversible fuse revocation applied to hardware owners already have—would remove the capability from the people this work concerns before they could learn of it. Public, simultaneous disclosure gives vendors and owners the same information at the same time and preempts no one. The work is framed as interoperability and right-to-repair research; the defensive recommendations are the early health check, the fuse-control allowlist and refusing the GPU-reset path.

## Summary

Row 0/1 zero-sense turns the Pascal fuse gate from a hard wall into a sensing state. With the override switch cleared, powering down the fuse macro and issuing a Row 0/1 sense makes Row 0/1 read as zero, clearing the fuse latch derived from `SW_OVERRIDE_FUSE` and the eight derived shadows. Raising the override switch then makes OPT shadows writable without touching other fuse rows; the payload restores the eight shadows from a snapshot after the target write. The privilege gate is opened by the signed DEVINIT path on the VDE Falcon, injected through the volatile `vbios=` key with the oracle/final H0/H1 capture. The recipe produced the first complete GP106 unlock (9→10 SM, verified under Linux and Windows), enabled 20 SMs on retail GTX 1070 and Quadro P4000 reports (the P4000 adding its second NVENC), re-enumerated 20 TPCs on our local GP104 whose GPC2 proved defective, and was confirmed on GP102 by two reports (28→30 SM). All changes are volatile; diagnostics and evidence are in `nv-uefi-unlocker`, and next steps are pre-unlock health prediction, sub-TPC defect decoding, the GP102 ROP/L2 slice and the scanned GP100 and GV100 families.

https://doi.org/10.5281/zenodo.25894032

## References

1. <a id="ref-1"></a>Jon Pry. *A Canary in the Crypto Mine: Defeating Stack Protection in a GPU Secure Coprocessor*. June 2026. doi:[10.5281/zenodo.20916111](https://doi.org/10.5281/zenodo.20916111).
2. <a id="ref-2"></a>`nv-uefi-unlocker`, release v2.3.0-rc8 (as of 2027-01-02). Repository: [github.com/physicsdolphin/nv-uefi-unlocker](https://github.com/physicsdolphin/nv-uefi-unlocker). Evidence and discussion: [PR #588](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/588), [PR #607](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/607), [PR #630](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/630), [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653), [PR #665](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/665), [PR #674](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/674), [PR #649](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/649), [PR #650](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/650), [PR #666](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/666), [issue #578](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/578), [issue #575](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/575), [issue #661](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/661) and [issue #651](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/651). Evidence directories under `docs/evidence/`: `gp104-1b81`, `gp104-1bb1-p4000`, `pascal-gp106-gp107-0102`, `gp102-1b06-ssdiag-0102`, `gp102-1b06-30sm-0102`, `gp100-15fa-ph402-32g`, and `gv100-titanv-v100` (PR #649).
3. <a id="ref-3"></a>K. Xing. *Exploration of Cryptocurrency Mining-Specific GPUs in AI Applications: A Case Study of CMP 170HX*. arXiv:[2505.03782](https://arxiv.org/abs/2505.03782), 2025.
4. <a id="ref-4"></a>NVIDIA 515.50 driver source archive (2022 leak). Internet Archive: [nvidia_leak_2022](https://archive.org/details/nvidia_leak_2022). SHA-256 `4a7887f66c88ffc3863ab9031301087572b52d529bc441eb7b4d7c8443d641e4`. Cited files: `integ/gpu_drv/stage_rel/drivers/common/inc/hwref/pascal/gp102/dev_fuse.h`, `nvdec_common_hs.h`, `tegrafuse.cpp`, `diag/mods/gpu/fuse/gp10x_fuse.cpp`, `pmu_sw/prod_app/clk/pascal/pmu_clkcntrgp100.c`.
5. <a id="ref-5"></a>This blog: {% post_link GB20xSBAnalysis "NVIDIA Blackwell (GB20x) Secure Boot Chain and Privilege Level Model" %}; {% post_link 64GigabyteBAR1on409048G "Adding 64 GB BAR1 Support to the RTX 4090 48G" %}.

## Appendix A: Register Reference

This appendix collects the register names, addresses, masks and observed values referenced in the text for readers who want to check the evidence. It is a reference, not an operating guide; the working implementation and its validation checks are in `nv-uefi-unlocker`. Addresses are BAR0 offsets and values are 32-bit words unless noted. GP102 and GP104 share the same fuse, shadow and override addresses.

**Table A1.** Fuse-control, override and security-shadow registers.

| Register | Address | Role and observed values |
| :--- | :--- | :--- |
| `FUSECTRL` | `0x21000` | Fuse-macro control. `PD_CTRL = 1` powers the macro down; `CMD_SENSE_CTRL = 3` issues a Row 0/1 sense; `CMD_WRITE = 2` burns OTP and is never issued by the tooling. Tooling allowlist for this register: `0x04000000`, `0x04000003`, `0x00000000`. Readback while powered down: `0xc4040000`; after clearing: `0xc0040000` (the GP102 report observed `0xc4060000` immediately after the sense write and `0xc4040000` after 5 ms). |
| `FUSEADDR` | `0x21004` | Row address for fuse reads; `0` selects Row 0. Read-only use in the control payload. |
| `FUSERDATA` | `0x21008` | Fuse read data. Row 0 reads `0x0000fcf1` on the GTX 1070; `SW_OVERRIDE_FUSE` is bit 5. |
| `FUSEWDATA` | `0x2100c` | Write-only fuse data; never written on this path. |
| `FUSETIME_PGM1/2/3` | `0x21018` area | Programming timing; never written on this path. |
| `PRIV2INTFC` | `0x21028` | Vendor sense routine pulses it; not written on the zero-sense path. |
| `EN_SW_OVERRIDE` | `0x21040` | Bit 0, software override switch. Baseline 0, set to 1 after zero-sense and left at 1 until reset. In the GTX 1070 control run, the 703-word dump differs from baseline only here (`0` → `1`). |
| `PTOP_SCRATCH1` | `0x2240c` | Bit 1 is the DEVINIT-complete flag that RM checks. |

The eight Row 0/1 security shadows, derived from Row 0 bits 6–15 and restored from a snapshot after zero-sense:

| Address | Shadow | Field | OTP source | GTX 1070 baseline |
| :--- | :--- | :--- | :--- | ---: |
| `0x211f8` | `OPT_JTAGKEY_ACC_DIS` | bit 0 | Row 0 bit 6 | 1 |
| `0x21218` | `OPT_SECURE_SEC_DEBUG_DIS` | bit 0 | Row 0 bit 7 | 1 |
| `0x21324` | `OPT_PRIVKEY_ACC_DIS` | bits 2:0 | Row 0 bits 10:8 | 4 |
| `0x21434` | `OPT_PRIV_SEC_EN` | bit 0 | Row 0 bit 11 | 1 |
| `0x2163c` | `OPT_SECURE_SECENGINE_DEBUG_DIS` | bit 0 | Row 0 bit 12 | 1 |
| `0x21640` | `OPT_SECURE_PMU_DEBUG_DIS` | bit 0 | Row 0 bit 13 | 1 |
| `0x21644` | `OPT_SECURE_NVDEC_DEBUG_DIS` | bit 0 | Row 0 bit 14 | 1 |
| `0x21648` | `OPT_SECURE_AUDIO_DEBUG_DIS` | bit 0 | Row 0 bit 15 | 1 |

The GP104 header marks `OPT_JTAGKEY_ACC_DIS` as `R--4R` even though measurement restores it; the GP102 header lists the same register as `RW-4R`. The `dev_fuse.h` block spans `0x21000..0x21f54`, defines 704 `NV_FUSE` registers, 703 readable (`FUSEWDATA` is write-only), and has 215 non-zero words on the GTX 1070 baseline.

### A.1 Privilege Masks

A PLM grants read access with bits 2:0 (L0–L2), write access with bits 6:4 (L0–L2), and reports violations in bits 3 and 7; L3/HS is not represented in the mask and bypasses it. The masks themselves are `RWE4R`: host writes are rejected or only clear the host's own allow bits.

**Table A2.** Privilege-level masks and FECS override values.

| Register | Address | GTX 1070 baseline | Protected block |
| :--- | :--- | ---: | :--- |
| `CTRL_PRIV_LEVEL_MASK` | `0x217f8` | `0xcf` | `EN_SW_OVERRIDE`, `FUSECTRL`; host L0 writes ignored; VDE payload writes `0x77` |
| `OPT_PRIV_LEVEL_MASK` | `0x217fc` | `0xff` | OPT shadows; L0–L2 access still requires `EN_SW_OVERRIDE` and `SW_OVERRIDE_FUSE` |
| `WDATA_PRIV_LEVEL_MASK` | `0x217f4` | `0x8f` | `FUSEWDATA`; L3 only |
| `KEY_PRIV_LEVEL_MASK` | `0x217e8` | `0x88` | key block; host reads return `0xbadf5108` |
| `SPEEDOINFO_PRIV_LEVEL_MASK` | `0x217ec` | `0xfc` | speedo block; host reads return `0xbadf510c` |
| `IDDQINFO_PRIV_LEVEL_MASK` | `0x217f0` | `0xfc` | iddq block; same poison value |

| FECS block | Address | Stock | Override |
| :--- | :--- | ---: | ---: |
| `FECS_OVR_PLM` | `0x409650` | `0x8f` | `0x77` |
| `FECS_FEATURE_OVERRIDE_QUADRO` | `0x409654` | `0x80` | `0x00998888` |
| `FECS_FEATURE_OVERRIDE_DP_SPEED_SELECT` | `0x40965c` | — | `0x8` or `0x9` tested, no effect |

### A.2 Topology Fuses

`OPT_*_DISABLE` records the commercial cut, `OPT_*_DISABLE_CP` is the wafer-test mirror, `OPT_*_DEFECTIVE` is the manufacturing defect marker, and `STATUS_OPT_*` is the read-only composite. `OPT_TPC_DISABLE` uses 5 bits per GPC; GP107 packs 3 bits per GPC.

**Table A3.** Topology fuse values by platform.

| Register | Address | GTX 1070 | GTX 1060 | GTX 1080 Ti | P4000 | P600 |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `OPT_GPC_DISABLE` | `0x21350` | `0x4` | `0` | `0` | `0x1` | — |
| `OPT_TPC_DISABLE` | `0x21354` | `0x7c00` | `0x1` | `0x21` | `0x3f` | `0x38` |
| `OPT_PES_DISABLE` | `0x21690` | `0x1c0` | `0` | `0` | `0x7` | — |
| `OPT_GPC_DISABLE_CP` | `0x2122c` | `0x4` | — | — | — | — |
| `OPT_TPC_DISABLE_CP` | `0x21230` | `0x7c00` | — | `0` | — | — |
| `OPT_PES_DISABLE_CP` | `0x21694` | `0x1c0` | — | — | — | — |
| `OPT_GPC_DEFECTIVE` | `0x215c4` | `0` | `0` | `0` | — | — |
| `OPT_TPC_DEFECTIVE` | `0x215c8` | `0` | `0` | `0` | — | — |
| `OPT_PES_DEFECTIVE` | `0x21698` | `0` | `0` | `0` | — | — |
| `STATUS_OPT_GPC` | `0x21c1c` | `0x34` | `0x3c` | `0` | `0x31` | — |
| `STATUS_OPT_TPC_GPC0` | `0x21c38` | `0` | `1` | `1` | `0x1f` | — |
| `STATUS_OPT_TPC_GPC1` | `0x21c3c` | `0` | — | `1` | — | `0x7` |
| `STATUS_OPT_TPC_GPC(2)` | `0x21c40` | `0x1f` | — | — | — | — |
| `STATUS_OPT_ROP_L2_FBP(5)` | `0x21d84` | — | — | `2` | — | — |

Other fuses referenced in the text: `OPT_OPENGL_EN` (`0x21200`), `OPT_ROP_L2_DISABLE` (`0x212c4`) and its mirror `OPT_ROP_L2_DISABLE_CP` (`0x212e4`), `OPT_DP_SPEED_SELECT` (`0x21224`, FP64), `OPT_SHF_SPEED_SELECT` (`0x2159c`, semantics unmeasured), and the Quadro P4000 cut `OPT_NVENC_DISABLE` (value `0x2`).

## Appendix B: Platforms

Table B1 lists the platforms, identifying details, software environments and evidence provenance. Local entries were measured in this work; online entries are third-party reports dated 2027-01-02 and were not locally reproduced; read-only entries are scans without unlock attempts.

**Table B1.** Platform details and evidence provenance.

| Platform | Chip / PCI ID | VBIOS | Software | Evidence |
| :--- | :--- | :--- | :--- | :--- |
| GTX 1070 (Gigabyte, subsystem `1458:3772`) | GP104 `10de:1b81` | `86.04.50.40.4A` | driver 580.105.08, Linux 6.12 | Local, [PR #588](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/588) |
| GTX 1070 (ASUS Strix, subsystem `1043:8599`) | GP104 `10de:1b81` | `86.04.50.40.F0` | Linux 580.196.11; Windows 582.66 | [PR #630](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/630) (Muskwak) |
| GTX 1060 3GB | GP106 `10de:1c02` | `86.06.3C.00.EE` | Linux; Windows 11 driver 531.30 | Local, [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| GTX 1080 Ti (EVGA K\|NGP\|N) | GP102 `10de:1b06`, rev a1 | `86.02.39.40.90` | Linux 6.17, driver 580.126.09, CUDA 13.0 | Online, [issue #578](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/578) (shieryou) |
| GTX 1080 Ti (EVGA SC2 HYBRID) | GP102 `10de:1b06` | — | Windows, unmodified driver | Online, [PR #665](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/665) (KenSoft) |
| Quadro P4000 (Dell OEM `1028:11a3`) | GP104GL `10de:1bb1` | `86.04.A7.00.0D` | driver 580.196.11 | [PR #607](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/607), [PR #630](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/630), [PR #674](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/674) |
| Quadro P600 | GP107 `10de:1cb2` | — | — | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| GTX 1080 (2 cards) | GP104 `10de:1b80` | — | — | [PR #653](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/653) |
| P104-100 (2 cards) | GP104 `10de:1b87` | — | — | [Issue #661](https://github.com/physicsdolphin/nv-uefi-unlocker/issues/661) (clfr41) |
| PH402 SKU 200 | GP100 `10de:15fa` | `86.00.3B.00.05` / `.06` | — | [PR #650](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/650) (arinawang11) |
| TITAN V (2 cards) | GV100 `10de:1d81` | — | 12 GiB | [PR #649](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/649) (arinawang11) |
| V100-SXM2 (2 cards) | GV100 `10de:1db1` | — | 16 GiB | [PR #649](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/649), [PR #666](https://github.com/physicsdolphin/nv-uefi-unlocker/pull/666) |

The evidence directories named in<sup><a href="#ref-2">[2]</a></sup> map to these platforms. `gp104-1b81` is the GTX 1070, `pascal-gp106-gp107-0102` covers the GTX 1060 3GB, Quadro P600 and GTX 1080, and `gp104-1bb1-p4000` is the Quadro P4000. For the GTX 1080 Ti, `gp102-1b06-ssdiag-0102` is the read-only GP102 scan and `gp102-1b06-30sm-0102` is PR #665. The GP100 PH402 is `gp100-15fa-ph402-32g`, and the GV100 cards are `gv100-titanv-v100`. The tooling referenced in the text (`ssdiag`, `tools/diag-unlock.py`, `build_plm_payload.py`, `vbios_patch.py`, `vbios_override_trial.py`, `pmu_dmem_read.py`, and the host probe and dump scripts) is maintained in the same repository.

## Appendix C: Measured Signatures

This appendix records the register readbacks and error signatures behind the claims in the body. Values are measured unless marked inferred.

### C.1 GTX 1070 (GP104)

**Table C1.** GTX 1070 experiment matrix.

| Run | Result |
| :--- | :--- |
| Baseline | `ENUM_GPC = 3`, 15 SM, driver initialization about 0.74 s; all `OPT_*_DEFECTIVE = 0` |
| Control (`EN_SW_OVERRIDE = 1` only) | Row 0 reads `0x0000fcf1` (bit 5 set); `OPT_GPC_DISABLE` write ignored, reads back `0x4`; `STATUS_OPT_GPC` stays `0x34` |
| Zero-sense, test write restored | driver initialization succeeds in 0.58 s; 703-word fuse dump differs from baseline only at `EN_SW_OVERRIDE` (`0` → `1`) |
| T1 (clear TPC only, GPC still disabled) | `ENUM_GPC = 3`, still 15 SM |
| T2 (clear GPC only, TPC/PES still disabled) | `ENUM_GPC = 4`; G2 `FS_GPC = 0x00040000` (0 TPC); driver initialization fails in 0.384 s with `0x24:0x51:1590` (StateInit `NV_ERR_NO_MEMORY`) |
| step4d (clear all six disable and mirror shadows) | `ENUM_GPC = 4`, `ENUM_FBP = 4`, `ENUM_ROP = 8`, `ENUM_SYS = 1`; G0–G3 `FS_GPC = 0x00040005`; driver initialization times out at 61.07 s with `RmInitAdapter failed! (0x25:0x65:1623)`; hot-only SBR repeat times out at 61.245 s |

**Table C2.** GPCCS health signatures on the GTX 1070.

| GPCCS signal | Healthy GPCs (G0, G1, G3) | GPC2 |
| :--- | :--- | :--- |
| `CPUCTL` | `0x60` (WAIT) | `0x50` (HALTED) |
| `IRQSTAT` | `0` | `0x10` |
| `RSTAT0` | — | `0x40000000` |
| `EXCI` | `0` | `0x00a0508e` (`EXCAUSE = 0xA` MISS_INS, `EXPC = 0x508e`; `0x00a070de` after hot-only SBR) |
| `MB0` | `0x87654321` | `0` (all mailboxes zero) |
| `MB2` / `MB14` | `1` / `0x1b81` | — |

The per-GPC GPCCS aperture starts at `0x500000 + g*0x8000`. In GPC2's first 8 KiB of instruction memory, 734 words are fixed bad values in bits 31:28 and about 58 words are unstable; the entry word at `0x08` reads `0x017ea4bd` instead of the healthy `0x817ea4bd`, turning `lcall 0x3181` into `lcall 0x3101`. The upper instruction memory (`0x2000..0x33ff`) matches a healthy GPC, the reported IMEM size is `0x3800` bytes, and the healthy GPCs' IMEM SHA-256 is `51f87e93f945ab26ba458850af9ec1ef2caad4689ad503dde37d6cdf6fb155a0`. GPC2's power, MMU and LTC registers match the other GPCs. A fundamental reset clears `EN_SW_OVERRIDE`, returns the six top-level shadows to `4 / 4 / 0x7c00 / 0x7c00 / 0x1c0 / 0x1c0` and `STATUS_OPT_GPC` to `0x34`; stock driver initialization then takes 0.740 s. Writing `0x201` to config space `0x700` (XVE `GPU_RESET`) locked the host.

The oracle image's validation failure is `RmInitAdapter failed! (0x31:0xffff:2767)` after about 0.13 s on the GTX 1070 (payload has run), and `(0x31:0xffff:2780)` after 0.04–0.08 s on the Quadro P4000 and GP106 (rejected before the payload runs, but H0/H1 are still written to PMU data memory).

### C.2 GTX 1060 3GB (GP106)

The 697-word fuse dump changes in exactly three places: `EN_SW_OVERRIDE` `0` → `1`, `OPT_TPC_DISABLE` `1` → `0`, and `STATUS_OPT_TPC_GPC0` `1` → `0`. `GPC0_FS` moves from `0x00040004` to `0x00040005`, the eight Row 0/1 shadows read `1, 1, 4, 1, 1, 1, 1, 1` before and after, and `FUSECTRL` reads `0xc0040000` both before and after. In the control run, `EN_SW_OVERRIDE` alone leaves `OPT_TPC_DISABLE` at `1` and also ignores a write of `1` to `OPT_OPENGL_EN`. Under Windows 11, the PMU devinit script that re-applies the topology has 9397 steps.

### C.3 GTX 1080 Ti (GP102)

Issue #578 reports `OPT_TPC_DISABLE` `0x21` → `0`, `STATUS_OPT_TPC_GPC0/1` `1` → `0`, the eight Row 0/1 shadows cleared and restored to `1, 1, 4, 1, 1, 1, 1, 1`, and `FUSECTRL` readbacks `0xc4040000` (powered down) and `0xc0040000` (after clear). All six GPCs report `FS_GPC = 0x00040005`, `CPUCTL = 0x60`, `MB0 = 0` and `EXCI = 0`. Once FECS completes startup it has consumed the startup mailbox pattern, so `MB0` reads zero; on the failed 1070 open, healthy GPCs still held `0x87654321` while FECS waited. `GR_TOPO` (`0x409604`) reads `0x0b060006` (6 active GPCs, 11 FBIO), and L2 is 2,883,584 B with a 352-bit bus. Driver initialization succeeds in 0.502 s for the 30 SM run and in 0.493 s for the dual 30 SM + Quadro run, and the steady-state A/B in the report compares stock 28 SM against 30 SM + Quadro. PR #665 reports `OPT_FT_REV = 0xa0` on its card and confirms that the override switch alone is still ignored there; its 30-SM card differs from the issue #578 card in vendor board design, Windows environment and benchmark suite.

The GP102 ROP/L2 cut is one slice: `STATUS_OPT_ROP_L2_FBP(5) = 2`, `ENUM_ROP = 11`, `TSTG_INFO_1 = 0x00020080`, giving 11 × 128 KiB × 2 = 2816 KiB of L2; restoring the twelfth slice would give 3072 KiB. The GP102 FECS values were verified separately on the issue #578 card: `FECS_OVR_PLM = 0x77`, `FECS_FEATURE_OVERRIDE_QUADRO = 0x00998888`, driver initialization in 0.515 s, with the stock VBIOS left at `0x8f` / `0x80` in the 30-SM run.

### C.4 Other Surfaces

On the GTX 1070 the L2 configuration reads `TSTG_INFO_1` (`0x14058c`) = `0x00020080`: 128 KiB slices, two per L2, eight LTCs, two LTC per FBP, four FBPs and eight ROPs, giving 2 MiB; CUDA reports `L2_CACHE_SIZE = 2097152`. The `RM_L2_MAX_WAYS_SYSMEM` registry key changes only the reported capacity, not the hardware. For SM issue rate, the leaked driver's `grGetSmIssueRateModifier_HAL` implements only Turing and Ampere and returns `NV_ERR_NOT_SUPPORTED` on Pascal; writing the FECS double-precision override selector to `0x8` or `0x9` left FP32 near 5933 GFLOPS and FP64 at 232–234 GFLOPS. The Quadro pipeline run initializes in 0.574 s, keeps the PCI device ID at `0x1b81` and the renderer string stock, and leaves `PTOP_DEBUG_1` (`0x22400`) at `0`.

### C.5 Quadro P4000 (GP104GL)

PR #674 reports on the Dell OEM P4000 (`10de:1bb1`): baseline 14 SM and one NVENC. Row 0/1 zero-sense clears both GPC0 (5 SM) and GPC1.TPC0, yielding `ENUM_GPC = 4`, `GPC_FS = 0x00040005` on all four GPCs, 20 SM, and no GPCCS faults. `OPT_NVENC_DISABLE` and `STATUS_OPT_NVENC` move `0x2` → `0`; after the first XVE software reset NVENC1 still returns `0xbadf1301`, and a second XVE software reset with a stock DEVINIT clears the error and brings NVENC1 up with `HWCFG = 0x20408040`. `EN_SW_OVERRIDE = 1` and the cleared Row 0/1 shadows persist across the XVE software resets. FP32 is 2269.0 GFLOPS stock and 2783.9 GFLOPS at 20 SM (+22.7% raw, +41.0–43.5% clock-normalized); multi-stream H.264 and HEVC encode gains reach about 50%.
