// 两岸各自贴住屏幕边缘，中央留给玩家的小屋。
function Cottage({ x, y, roof, shop = false }: { x: number; y: number; roof: string; shop?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect x="51" y="2" width="9" height="30" fill="#bb8772" />
      <path d="M0 27 18 4H56L74 27V71H0Z" fill="#ffe9bf" />
      <path d="M38 27 56 4 74 27V71H38Z" fill="#efd1a5" />
      <path d="M-5 28 15 1H58L79 28H72L56 9 41 28Z" fill={roof} />
      <path d="M-3 28H39" stroke="#534762" opacity=".18" strokeWidth="5" />
      <path d="M6 39h10v13H6zm16 0h10v13H22zm29-13h9v11h-9z" fill="var(--town-window)" />
      <path d="M49 71V52a7 7 0 0 1 14 0v19" fill="#836964" />
      {shop && <path d="M-2 40H39" stroke="#fff6d9" strokeWidth="9" />}
      {shop && <path d="M-2 40H39" stroke={roof} strokeWidth="9" strokeDasharray="6 6" />}
    </g>
  );
}

function Poplar({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 55v19" stroke="#856b59" strokeWidth="5" />
      <path d="M0 0C-9 0-18 36-14 52Q0 72 14 52C18 36 9 0 0 0Z" fill="#70a58d" />
      <path d="M0 4Q6 25 2 51" stroke="#97c59d" fill="none" strokeWidth="5" strokeLinecap="round" />
    </g>
  );
}

export function WorldBackdrop() {
  return (
    <div className="world-backdrop" aria-hidden>
      <div className="world-stars" />
      <div className="world-cloud c1" />
      <div className="world-cloud c2" />
      <div className="world-cloud c3" />
      <div className="town-ridge" />
      <div className="town-river" />
      <svg className="town-bank west" viewBox="0 0 410 238">
        <path fill="#91bea9" d="M0 118Q74 56 218 143L410 216H0Z" />
        <Poplar x={43} y={63} />
        <Cottage x={-16} y={99} roof="#61849d" />
        <g transform="translate(98 12)">
          <path d="M0 32V0" stroke="#7d6870" strokeWidth="3" />
          <path fill="#da755a" d="M1 0 23 6 1 12Z" />
          <path d="M-19 61H19L24 163H-24Z" fill="#fff0cb" />
          <path d="M-26 62 0 16 26 62Z" fill="#67899b" />
          <path d="M-11 96V81a11 11 0 1 1 22 0v15Z" fill="#806365" />
          <path d="M-8 92q3-3 3-10a5 5 0 0 1 10 0q0 7 3 10Z" fill="#ffce65" />
          <circle cy="94" r="2" fill="#ffce65" />
          <path d="M-23 101h46" stroke="#d79a69" strokeWidth="5" />
        </g>
        <Poplar x={142} y={85} />
        <Cottage x={46} y={139} roof="#c67463" shop />
        <Cottage x={126} y={134} roof="#d49563" />
        <Poplar x={222} y={142} />
        <path fill="#8aba8f" d="M0 167Q100 201 234 188L391 223H0Z" />
        <path d="M-10 210Q27 157 61 210Q90 163 145 214Q210 182 283 220L0 235Z" fill="#73a58b" />
      </svg>
      <svg className="town-bank east" viewBox="0 0 410 238">
        <path fill="#96bda9" d="M0 213Q83 184 186 89Q315 24 410 87V216Z" />
        <g transform="translate(306 57)">
          <path d="M-35 42V0a35 35 0 1 1 70 0v42Z" fill="#ffe7bb" />
          <path d="M-38 0a38 38 0 0 1 76 0Z" fill="#6694a5" />
          <path d="M-14-34Q-22-22-22 0" fill="none" stroke="#48667d" strokeWidth="10" />
          <path d="M-15-15-48-33" stroke="#536479" strokeWidth="9" />
          <path d="M-46-40-52-27" stroke="#d5a56d" strokeWidth="6" />
          <path d="M-41 1H41" stroke="#5d7888" strokeWidth="6" />
          <path d="M-29 19H30" stroke="var(--town-window)" strokeWidth="12" strokeDasharray="8 9" />
        </g>
        <path fill="#79aa93" d="M105 197Q304 25 410 100V218Z" />
        <Poplar x={360} y={50} />
        <Poplar x={232} y={88} />
        <Cottage x={321} y={112} roof="#c5785f" />
        <Cottage x={245} y={124} roof="#647f9d" />
        <Cottage x={172} y={143} roof="#cc7861" shop />
        <Poplar x={331} y={138} />
        <path fill="#87b58c" d="M24 222Q155 154 253 190Q330 160 410 172V226Z" />
        <path fill="#6b9d84" d="M145 219Q210 177 294 205Q322 142 366 199Q391 168 410 172V233Z" />
      </svg>
      <div className="town-meadow" />
      <div className="town-flowers" />
    </div>
  );
}
