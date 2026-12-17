// 星布谷地风小星球远景背景：柔光天幕、闪烁星尘、飘浮云朵、弧形草坡与小花。

export function WorldBackdrop() {
  return (
    <div className="world-backdrop" aria-hidden>
      <div className="world-stars" />
      <div className="world-cloud c1" />
      <div className="world-cloud c2" />
      <div className="world-cloud c3" />
      <div className="planet-arc-back" />
      <div className="planet-arc-front" />
      <div className="planet-flowers" />
    </div>
  );
}
