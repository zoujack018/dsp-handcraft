# 韩文用词表（翻页面上的字时照这张表，补翻译时也照这个）

游戏自己的叫法优先（物品、建筑、配方名在 `names.js`，游戏里的按钮、科技名用 `node tools/i18n/game-term.mjs out/locale 1042 <中文词>` 查）。没有游戏叫法的照下表。标「游戏的叫法」的都用 game-term.mjs 对过。

| 中文 | 英文（页面现在的） | 韩文 |
|---|---|---|
| 蓝图 | blueprint | 청사진（游戏的叫法） |
| 蓝图生成器 | Blueprint Generator | 청사진 생성기（页头、信标写 DSP 청사진 생성기） |
| 戴森球生成器 | Sphere Generator | 스피어 생성기（顶栏标签；全名 다이슨 스피어 생성기） |
| 量产计算器 | Production Calculator | 생산 계산기 |
| 生成蓝图 | Generate blueprint | 청사진 생성 |
| 复制蓝图 | Copy blueprint | 청사진 복사（「复制」游戏叫 복사；「已复制」照游戏的「제조법 복사 완료」写 복사 완료） |
| 粘贴蓝图代码（游戏按钮） | Paste Blueprint Code | 청사진 코드 붙여넣기（游戏的叫法） |
| 批量建造（科技） | Mass Construction | 대량 건설（游戏的叫法） |
| 配方 | recipe | 제조법（游戏的叫法） |
| 科技 | Technology | 기술（游戏的叫法） |
| 研究 / 解锁 | research / unlock | 연구 / 해금（游戏的叫法） |
| 增产剂 | Proliferator | 가속제（游戏的叫法） |
| 增产（额外产出） | Extra products / Extra | 추가 생산（游戏的叫法；短的地方写「추가」） |
| 加速（生产加速） | Speedup / Speed | 생산 가속（游戏的叫法；短的地方写「가속」） |
| 喷涂机 | Spray Coater | 스프레이 분사기（游戏的叫法） |
| 喷（增产剂） | spray | 분사하다（游戏的叫法：喷涂次数 = 분사 횟수） |
| 传送带（泛指） | belt | 벨트（一级的那种游戏叫 컨베이어 벨트） |
| 分拣器 | sorter | 분류기（游戏的叫法；一级的也就叫这个） |
| 集装分拣器 | Pile Sorter | 스택 분류기（游戏的叫法） |
| 集装 / 叠 N 层（带上叠放） | stack / stack of N | 중첩 / N스택（游戏的叫法：「卸货时最多能输出 {0} 层堆叠货物」= 최대 {0}스택의 중첩 화물；층 留给高架的层，别混） |
| 物流站 | station | 물류 정거장（游戏的叫法；短：정거장） |
| 行星内物流运输站 / 星际物流运输站 | PLS / ILS | 행성 내 화물 정거장 / 성간 화물 정거장（游戏的叫法；短：행성 정거장 / 성간 정거장） |
| 卫星配电站 | Satellite Substation | 위성 변전소（游戏的叫法） |
| 电力感应塔 | Tesla Tower | 테슬라 타워（游戏的叫法） |
| 分馏塔 | Fractionator | 분별기（游戏的叫法；「分馏」这个动作游戏叫 분리，如 중수소 분리） |
| 全息信标 | Holo Beacon | 홀로그램 신호기（游戏的叫法） |
| 储物仓 | Storage | 저장고（游戏的叫法；小型、大型：소형 저장고 / 대형 저장고，短：소형 / 대형） |
| 物流配送器 | Logistics Distributor | 물류 센터（游戏的叫法） |
| 工厂（泛指生产建筑） | factory | 공장 |
| 熔炉 / 制造台 / 化工厂 / 研究站 | smelter / assembler / chemical plant / lab | 제련기 / 조립기 / 화학 정제소 / 연구소（游戏的叫法） |
| 原料 | input / raw material | 원료（游戏的叫法） |
| 目标产物 | target product | 목표 생산물（短：목표） |
| 产物 | product | 생산물（游戏的叫法） |
| 副产物 | byproduct | 부산물（游戏的叫法） |
| 外部供应 | external supply | 외부 공급（「由外部供给」写 외부에서 공급） |
| 每分钟 / 「/分」 | per minute / /min | 분당 / /분（游戏的叫法：분당 생산량、900/분） |
| 利用率 | utilization | 활용률（空间利用率：공간 활용률。游戏的「利用率」是机器的 가동률，意思不同，别用） |
| 建设纬度 / 赤道 / 高纬度 | Build latitude / Equator / High latitude | 건설 위도 / 적도 / 고위도（위도、적도 是游戏的叫法） |
| 排列方案：有带 / 无带 / 一塔一物 | Layout: Belted / Beltless / Station | 배치 방식: 벨트형 / 무벨트형 / 1정거장 1품목（左栏三格写 벨트형 / 무벨트형 / 정거장형） |
| 无带流（蓝图） | beltless (blueprint) | 무벨트（무벨트 청사진） |
| 搜索力度：标准 / 美观 | Search effort: Standard / Polished | 탐색 강도: 표준 / 정밀（「搜索物品」那种找东西的是 검색，游戏的叫法） |
| 格 | cell | 칸（游戏的叫法，如「100칸 표시 범위」） |
| 层（高架的层） | level | 층（游戏的叫法：传送带「建造高度 : {0} 层」= 건설 높이 : {0} 층；半层写 0.5층） |
| 用电 / 待机 / 满负荷 | power / idle / full load | 전력 소비 / 대기 / 풀가동（전력 소비、대기 是游戏的叫法） |
| 深色模式 / 浅色模式 | Dark mode / Light mode | 다크 모드 / 라이트 모드 |
| 返回计算器 | Back to calculator | 계산기로 돌아가기（「返回」游戏叫 돌아가기） |
| 源代码 | Source code | 소스 코드 |
| 手搓（产线） | handcrafted (line) | 수작업（수작업 생산 라인） |
| 产线 | line / production line | 생산 라인（游戏的叫法；短：라인） |
| 中间产物 | intermediate | 중간 생산물 |
| 原矿 / 珍奇矿 / 开采 / 黑雾掉落 | raw ore / rare resources / mined / Dark Fog drop | 자원 / 희귀 광물 / 채굴 / 다크 포그 드롭（后三个是游戏的叫法） |
| 物品 / 建筑 / 设备（计算器） | Items / Buildings / Buildings | 아이템 / 건물 / 시설（아이템、건물 是游戏的叫法） |
| 阵列（弹射器阵列等） | array | 배열（建筑名 + 배열：전자기 레일 이젝터 배열；太阳能环：태양 전지 패널 링） |
| 带子区（无带蓝图） | belt area | 벨트 구역 |
| 地面 / 高架 | Ground / Elevated | 지상 / 고가（고가 벨트；지상 是游戏的叫法） |
| 供电 / 供电范围 / 电网 / 供电设施 | Power / power range / grid / power building | 전력 공급 / 전력 공급 범위 / 전력망 / 전력 공급 시설（游戏的叫法） |
| 电线杆（风机、能量枢纽自己就是） | power pole | 전신주 |
| 物流方式 | Logistics | 물류 방식 |
| 供应 / 需求 / 仓储；本地 / 星际 | Supply / Demand / Storage; Local / Remote | 공급 / 수요 / 저장; 로컬 / 성간（游戏的叫法：로컬 공급、성간 수요、로컬 저장） |
| 物流站设置：最大充能功率 / 运输机最远路程 / 运输船最远路程 / 曲速启用路程 / 运输机起送量 / 运输船起送量 / 翘曲器必备 | Max. charging power / Drone transport range / Vessel transport range / Distance to enable warp / Min. load of drones / Min. load of vessels / Warpers required | 최대 충전 전력 / 화물 드론 최대 거리 / 화물선 최대 거리 / 워프 작동 거리 / 화물 드론 최소 운송량 / 화물선 최소 운송량 / 워퍼 필수 구비（游戏的叫法） |
| 空间翘曲器 / 翘曲器 | Space Warper / warper | 우주 워퍼 / 워퍼（游戏的叫法） |
| {0} 号口 / 进 / 出 | port {0} / in / out | {0}번 포트 / 투입 / 추출（포트、투입、추출 是游戏的叫法） |
| 自动集装机 / 四向分流器 | Automatic Piler / Four-way Splitter | 자동 중첩기 / 분배기(4방향)（游戏的叫法；短：중첩기 / 분배기） |
| 普通 / 高速 / 极速传送带 | Conveyor Belt Mk.I / Mk.II / Mk.III | 컨베이어 벨트 / 고속 컨베이어 벨트 / 초고속 컨베이어 벨트（游戏的叫法，没有 Mk；短：일반 벨트 / 고속 벨트 / 초고속 벨트） |
| 普通 / 高速 / 极速 / 集装分拣器 | Sorter Mk.I / Mk.II / Mk.III / Pile Sorter | 분류기 / 고속 분류기 / 초고속 분류기 / 스택 분류기（游戏的叫法；短：일반 / 고속 / 초고속 / 스택） |
| Mk.I / Mk.II / Mk.III（增产剂、制造台） | Mk.I / Mk.II / Mk.III | MK.I / MK.II / MK.III（游戏韩文写大写 K：가속제 MK.I、조립기 MK.I） |
| 科技：集装分拣器改良 / 运输站集装物流 / 垂直建造 / 超级磁场发生器 | Pile Sorter Upgrade / Station Integrated Logistics / Vertical Construction / Super Magnetic Field Generator | 스택 분류기 업그레이드 / 화물 정거장 통합 운송 / 수직 건설 / 초자기장 생성기（游戏的叫法） |
| 未研究 / N 级（科技等级） | Not researched / Level N | 미연구 / N레벨（레벨 是游戏的叫法；短：Lv.N） |
| 叠（研究站、仓竖着叠） | N stacks × M high | N개 × M층（竖着叠的写 층，带上叠的才写 스택） |
| 一塔一物的「带」（产量单位） | belt | N벨트（1벨트 = 벨트 분당 운송량 × 정거장 출력 스택 수） |
| 满载模式（一塔一物） | Full load | 최대 적재 모드 |
| 纬度带 / 分割线 | latitude band / band line | 위도대 / 경계선（游戏报错里叫 회귀선：「청사진 서브 구역이 회귀선에 의해 분할되었습니다」，引游戏的话时照搬） |
| 宽度上限 / 长度上限 / 长宽比 / 不限 | Max width / Max length / aspect ratio / No limit | 최대 너비 / 최대 길이 / 종횡비 / 제한 없음 |
| 图纸 / 排布 / 布线图 / 线路 | drawing / lay out / layout / route | 도면 / 배치 / 배치도 / 경로 |
| 检查 / 检查通过 | Checks / Checks passed | 검사 / 검사 통과 |
| 退火 / 轮 | annealing / round | 어닐링 / 라운드 |
| 预计（用时） / 秒 | expected / s | 예상 / 초（「预计约 {0} 秒」：예상 약 {0}초） |
| 档（选项的一档） | tier / band | 단계（纬度那两档说 위도대） |
| 台 / 座、个 / 处 | ×N / N / places | 대（机器）/ 개 / 곳（数字后面紧接：3대、2개、4곳） |
| 行 / 列 / 第 N / 东西南北 | row / column / Nth / east, west, south, north | 행 / 열 / N번째 / 동·서·남·북（游戏的叫法，如「10번째 행」） |
| 粘贴 / 拆掉 / 原地 / 转 90° | paste / dismantle / in place / rotate by 90° | 붙여넣기 / 철거 / 제자리 / 90° 회전（붙여넣기、철거、회전 是游戏的叫法） |
| 一张（蓝图） / 分 N 份粘贴 | one blueprint / paste N copies | 1장 / N개로 나눠 붙여넣기（每份：개당） |
| 恒星光度 / 风能利用率 / 星图 | Star luminosity / Wind power ratio / starmap | 항성 광도 / 풍력 에너지 이용률 / 성계 지도（游戏的叫法） |
| 工作 / 额定功率 | working / rated power | 작동 / 정격 전력（游戏的叫法） |
| 开 / 关；关闭 / 取消 / 确定 / 删除 / 重命名 / 自动 | On / Off; Close / Cancel / OK / Delete / Rename / Auto | 켜기 / 끄기; 닫기 / 취소 / 확인 / 삭제 / 이름 바꾸기 / 자동（除了 닫기 都是游戏的叫法；游戏关面板写 끄기，页面关弹窗、简介写 닫기） |

写法：照游戏韩文界面的口气。按钮、标签、表头写短的名词（「청사진 생성」「복사」「닫기」）；说明、提示写 합니다체（游戏：「~ 표시됩니다」「~ 가능합니다」），要玩家去做的写「-세요」（游戏：「제조법을 선택하세요」）；检查结果、状态、报错这类短句写名词结尾（游戏：「제조법 복사 완료」「전력망 미연결」「생산물 적체」，页面如「검사 통과」「벨트 연결 불가」）。不用 해요체、반말。空格照韩文正字法：词和词之间空格，助词、词尾贴着前面的词。标点全用半角（, . : ; ( ) ! ?），后面空一格，括号前也空一格（页面拼句子时没翻的中文括号也换成这样）；引用页面上的按钮、选项、科技名用半角双引号（"청사진 생성"、"수직 건설"，没翻的「」页面也换成 "…"）；范围写 ~（23.4°~64.8°）；值里不能有汉字。数字和单位：每分钟写 `60/분`，量词、时间紧接数字（`3대`、`2개`、`10초`、`5칸`、`4스택`、`2층`），带符号的单位空一格（`12 MW`、`300 kW`、`3.5 m`），百分号紧接（`25%`）。占位符后面别直接接看收音的助词（이/가、을/를、은/는、와/과、으로/로）：{0} 换进来的名字有的有收音、有的没有，改用不变的（의、에、에서、도、만、까지），或者把句子改成「{0}: …」，实在要接就照游戏写 이(가)、을(를)、(으)로。韩文一个字比拉丁字母宽，左栏只有约 260 px：标签去掉助词、写短，长的话放进悬停说明。
