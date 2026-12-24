/** 로비·결과가 함께 쓰는 배경. 빛의 방향(왼쪽 위)과 지평선을 한 곳에서 정한다. */
export function Scene() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="scene-sun" />
      <div className="scene-cloud a" />
      <div className="scene-cloud b" />
      <div className="scene-cloud c" />
      <svg className="scene-hills" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="hill-far" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor="#c9f0d2" />
            <stop offset="1" stopColor="#8fd9b4" />
          </linearGradient>
          <linearGradient id="hill-mid" x1="0" y1="0" x2="0.35" y2="1">
            <stop offset="0" stopColor="#b7ea9c" />
            <stop offset="1" stopColor="#62c07c" />
          </linearGradient>
          <linearGradient id="hill-near" x1="0" y1="0" x2="0.2" y2="1">
            <stop offset="0" stopColor="#a4e070" />
            <stop offset="0.45" stopColor="#5fbf58" />
            <stop offset="1" stopColor="#3f9d4c" />
          </linearGradient>
          <radialGradient id="hill-glow" cx="0.5" cy="0" r="0.6">
            <stop offset="0" stopColor="#fdfbd0" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fdfbd0" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path
          d="M0 150C150 70 300 60 460 130s300 60 470-10 340-60 510 40v260H0Z"
          fill="url(#hill-far)"
        />
        <path
          d="M0 220c190-90 330-70 520-10s330 70 520-10 260-60 400-10v230H0Z"
          fill="url(#hill-mid)"
        />
        <path d="M0 290c260-90 480-120 720-120s480 40 720 130v120H0Z" fill="url(#hill-near)" />
        <path d="M0 290c260-90 480-120 720-120s480 40 720 130v120H0Z" fill="url(#hill-glow)" />
      </svg>
    </div>
  );
}
