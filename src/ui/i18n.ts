export type Lang = "en" | "zh";

const zh: Record<string, string> = {
  tagline: "引力 N 体模拟观测台",
  step: "单步",
  reset: "重置",
  speed: "速度",
  scenarios: "场景",
  bodies: "天体数量",
  seed: "随机种子",
  regenerate: "重新生成",
  physics: "物理引擎",
  solver: "引力求解器",
  integrator: "积分器",
  theta: "张角阈值",
  timestep: "时间步长",
  softening: "软化长度",
  gravity: "引力常数",
  visuals: "视觉效果",
  trails: "运动轨迹",
  glow: "辉光",
  tree: "四叉树网格",
  vectors: "速度矢量",
  follow: "跟随选中天体 / 质心",
  trailLength: "轨迹长度",
  tools: "工具",
  brushMass: "新天体质量",
  launchHint: "在空白处按下并拖动可发射新天体；点击天体可查看详情。",
  export: "导出 JSON",
  import: "导入 JSON",
  share: "复制链接",
  snapshot: "保存 PNG",
  telemetry: "实时遥测",
  statBodies: "天体数",
  statTime: "模拟时间",
  statFps: "帧率",
  statStep: "毫秒 / 步",
  statEnergy: "总能量",
  statDrift: "能量漂移",
  kinetic: "动能",
  potential: "势能",
  total: "总能量",
  selected: "选中天体",
  deleteBody: "移除天体",
  helpIntro:
    "实时二维引力模拟器。每个天体都会吸引其他所有天体；Barnes–Hut 四叉树用质心近似远处的天体群，因此浏览器中也能模拟数千个天体。",
  kPlay: "播放 / 暂停",
  kStep: "前进一步",
  kReset: "重新开始当前场景",
  kTrails: "开关轨迹",
  kTree: "开关四叉树网格",
  kFit: "适应视图",
  kDelete: "移除选中天体",
  kMouse: "鼠标",
  kPan: "拖动空白处：平移 · 滚轮：缩放 · 从某点拖出：发射天体",
  close: "关闭",
};

export function applyLang(lang: Lang): void {
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.querySelectorAll<HTMLElement>("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n!;
    if (!el.dataset.en) el.dataset.en = el.textContent ?? "";
    el.textContent = lang === "zh" ? (zh[key] ?? el.dataset.en) : el.dataset.en;
  });
}
