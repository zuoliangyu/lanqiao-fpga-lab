# 为 CT137A 实验台导出单个 .vo 文件

实验台在浏览器本地读取一份 Quartus Verilog 功能网表。拿到现成的 .vo 后，直接从本机选择文件即可，运行时不需要安装 Quartus，也不用把源码或网表发给服务器。导出脚本只调用本机工具和文件系统。

## 先判断手里有什么

| 已有材料 | 操作 |
| --- | --- |
| 已导出的兼容 .vo | 在实验台直接载入。 |
| QPF、QSF、源文件及对应的有效 db 目录 | 用默认命令复用数据库，只运行 EDA Netlist Writer。 |
| 只有完整工程，没有 db，或刚改过代码、约束、器件 | 加 -Synthesize，在导出前执行一次 Analysis & Synthesis。 |
| 只有 .sof、.pof 或 .rbf | 这些是设备配置数据。请取得对应工程或向作者索取 .vo，改扩展名无效。 |

## Windows 导出

在实验台项目根目录打开 PowerShell。以下示例使用 Quartus Prime Standard 18.1，目标器件为 Cyclone IV E EP4CE6E22C8。课程发布包通常不含 db，可以直接用第二条命令。

~~~powershell
$project = 'D:\FPGA\course\01_basic\006_UART_Echo\Project\lesson006.qpf'
$dest = 'D:\FPGA\vo'

# 已有当前版本的数据库
.\tools\export-vo.ps1 -Project $project -OutputDirectory $dest

# 没有数据库，或设计有改动
.\tools\export-vo.ps1 -Project $project -OutputDirectory $dest -Synthesize
~~~

两条命令按情况选一条。生成后载入 D:\FPGA\vo\lesson006.vo。输出目录省略时默认使用当前目录。已存在同名文件时，另选目录或显式追加 -Force。Quartus 安装位置不同可追加 -QuartusBin 'C:\intelFPGA\18.1\quartus\bin64'。

脚本要求 QPF 与 QSF 同名，只有一个同名修订，名称使用英文字母、数字、下划线、短横线或小数点。工程依赖要在 QPF 所在目录内或使用 011 的相邻 src 布局，不能只复制 QPF。脚本在英文 TEMP 路径建立一次性副本，跳过常见输出目录和版本库。默认复制 db，指定 -Synthesize 时跳过旧 db。完成后只保留目标 .vo，清理脚本自己的临时副本。脚本不会判断旧数据库是否与当前源码一致。若工程依赖父目录、外部 IP 或自定义 Tcl，请在自己的完整可信工作副本中用 Quartus 处理。

## 手工导出

在独立工程副本的 QPF 所在目录执行。已有有效数据库时可以跳过 quartus_map。以下命令会在当前工作副本创建或更新编译产物。

~~~powershell
$bin = 'D:\intelFPGA\18.1\quartus\bin64'
& "$bin\quartus_map.exe" lesson006 --write_settings_files=off
& "$bin\quartus_eda.exe" lesson006 --simulation --tool=modelsim --format=verilog --functional=on --output_directory=out --write_settings_files=off
~~~

检查命令执行成功后选择 out\lesson006.vo。本流程不需要全编译、布局布线、烧录或另附 .sdo。若要上板，请按原课程步骤生成并下载 SOF。

### 011 综合工程的特殊目录

本课的 QPF 位于 Project/prj，源码在同级的 Project/src。只复制 prj 会丢失相对路径引用。上面的导出脚本已支持此布局，检测到 ../src 引用时会同时复制源码。也可手工导出，以下假设整个工程副本放在 D:\FPGA\lesson011\Project。

~~~powershell
Set-Location D:\FPGA\lesson011\Project\prj
$bin = 'D:\intelFPGA\18.1\quartus\bin64'
& "$bin\quartus_map.exe" fpga_demo --parallel=2 --write_settings_files=off
& "$bin\quartus_eda.exe" fpga_demo --simulation --tool=modelsim --format=verilog --functional=on --output_directory=out --write_settings_files=off
~~~

生成文件为 out\fpga_demo.vo。实验台样例仅将它改名为 lesson011.vo，保持内部模块名和连接不变。

## 课程样例怎么检查

18 份网表取自《2027 蓝桥杯 FPGA 课程》的 01_basic（001～011）、02_advanced（P001～P005）、03_exams（T001、T002）各讲 Project 目录。使用 Quartus Prime Standard 18.1.0 Build 625 在独立工程副本生成，保留网表头。以下为按源码和讲义整理的检查目标，时间以 50 MHz 仿真时钟为准。

| 文件 | 原工程 | 外部信号与预期行为 |
| --- | --- | --- |
| lesson001.vo | 001_Board_LED | led[7:0] 为 11111110，低有效，只有 LD1 亮。 |
| lesson002.vo | 002_LED_Running | 复位后 LD1 亮。12,500,000 拍换一位，250 ms 一步。 |
| lesson003.vo | 003_Key_Debounce | s1 低有效，每 10 ms 采样一次。按下和松开各保持 50 ms，计数只加一次。 |
| lesson004.vo | 004_Seven_Segment | dula 为段选，wela 为位选，均低有效。每 50,000 拍换位，八位一轮为 8 ms。跨完整扫描观察 1234.5678。 |
| lesson005.vo | 005_Buzzer | 复位释放后，首个 100 ms 内 buzz 发出 1 kHz 方波，ld1 低电平点亮，随后约 900 ms 静音。 |
| lesson006.vo | 006_UART_Echo | uart_rx 和 uart_tx 使用 115200 8N1。发单字节 0x41，收到同一字节，LD1 和 LD7 亮。 |
| lesson007.vo | 007_ADC_Sampling | 通过 I²C 读取 RV1，最右三位显示 000～255。LD1 亮表示读数异常，显示保留上次成功值。 |
| lesson008.vo | 008_DAC_Output | 复位显示 000，依次按 S1 得 064、128、192、255、000。实际 TP1 电压需实测。 |
| lesson009.vo | 009_EEPROM_AT24C02 | 启动读取 AT24C02 地址 0xF0。S1 只修改缓存，S2 写入后回读比较，注意会覆盖原值。 |
| lesson010.vo | 010_RTC_DS1302 | 每约 200 ms 读取 DS1302，右六位显示 HH.MM.SS。时钟停振或时间无效时会尝试初始化。 |
| lesson011.vo | 011_Integrated_Demo | S1 切换欢迎、ADC、EEPROM、RTC 显示和校时五页。用到 I²C、DS1302、UART 及片内双口 RAM。 |
| P001.vo | P001_Key_LongPress | 消抖后按住 S1 约 750 ms 加四步，松开后停止。S3 切换步长。 |
| P002.vo | P002_PWM_Frequency | 复位后一整秒显示 1000 · 0050。依次按 S1、S2，每次等一整秒，分别显示 1000 · 0060、2000 · 0060。 |
| P003.vo | P003_ADC_Filter | RV1 输入，左四位显示码值，右四位显示毫伏。默认 16 点平均，S1 切换单点。 |
| P004.vo | P004_SRAM | 外部 SRAM 的 ram_data 为 8 位双向总线。S3 写入并读回，S4 单独读。复位控制器后再读，核对 SRAM 保留的值。 |
| P005.vo | P005_SPI_Flash | S1 读 U7 的 JEDEC ID，目标为 EF 40 18。原课默认关闭写擦，U6 是配置存储器。 |
| T001.vo | T001_17th_Process_Controller | ADC ≥ 128 时按 S1 可启动，检查阶段 ADC < 32 时进入故障。观察 pulse_out 和状态灯。 |
| T002.vo | T002_16th_Pulse_Generator | 录入 20%、10%、80% 三段，各持续 3、4、4 秒。第 11 秒单次模式返回录入，循环模式回到首段。 |

### 导出记录与分层验证

本次 007～011、P001～P005、T001、T002 分别在独立副本运行 quartus_map 和 quartus_eda。12 份分析综合全部 0 错误，EDA Netlist Writer 全部 0 错误、0 警告。分析综合阶段的普通警告数如下。

| 课号 | 007 | 008 | 009 | 010 | 011 | P001 | P002 | P003 | P004 | P005 | T001 | T002 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 警告数 | 8 | 8 | 8 | 2 | 18 | 5 | 14 | 11 | 0 | 6 | 19 | 14 |

警告涉及赋值位宽截断、连通性检查、常量输出、未使用的输入或逻辑、RAM 推断等。011 的串口接收缓存生成 8 个 cycloneive_ram_block 实例，需支持相应的双端口读写和旁路行为。007、008、009、011、P003 及两道真题依赖 I²C；010 和 011 还需要 RTC；P004、P005 分别需要外接 SRAM 和 SPI Flash 的设备模型。网表能加载、外设能响应、整套实验已复现是不同层次的验证。浏览器实测范围见 [验证记录](VALIDATION.md)。

## 适用边界与许可

- 解析器只处理支持的单模块、二值、功能仿真原语和端口。其他器件系列、版本、双向引脚、PLL、专用 RAM、多时钟设计及未经验证的 IP 可能需要额外支持。导出成功只说明 Quartus 能写出文件。
- 功能仿真不含布局布线延迟、板上电气特性或引脚位置校验。不要用结果替代时序报告和实板测试。
- 网表可能保留信号名、层次和逻辑结构。对外分享网表即会披露相关设计细节。
- Quartus 输出文件头标注 ModelSim (Verilog) 用途和 Intel 许可条件。该实验台是独立的课程验证工具。使用或分发前请核对适用的 Quartus、器件及第三方 IP 许可。公开部署时，只有已获授权的设计才能作为可下载样例，并应保留源文件的版权与许可说明。

