// A lightweight vector drawing of the lab workstation for the reservation header.
export default function Workstation() {
  return (
    <svg className="art" aria-hidden="true" viewBox="0 0 600 260" fill="none">
      <defs>
        <linearGradient id="case" x2=".22" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#becff9" />
        </linearGradient>
        <linearGradient id="shade" x2="1" y2=".6">
          <stop stopColor="#657eb9" />
          <stop offset="1" stopColor="#b5d0ff" />
        </linearGradient>
        <linearGradient id="side">
          <stop stopColor="#eef6ff" />
          <stop offset="1" stopColor="#9ebdf5" />
        </linearGradient>
        <linearGradient id="display" x1=".05" y1="1" x2=".94" y2="0">
          <stop stopColor="#3438ad" />
          <stop offset=".53" stopColor="#24348a" />
          <stop offset="1" stopColor="#101e59" />
        </linearGradient>
        <linearGradient id="glass" x1="0" y1="0" x2="1" y2=".7">
          <stop stopColor="#7cfdff" stopOpacity=".98" />
          <stop offset="1" stopColor="#67b2ff" stopOpacity=".26" />
        </linearGradient>
        <linearGradient id="top" x2="1" y2=".7">
          <stop stopColor="#fbfeff" />
          <stop offset="1" stopColor="#dceaff" />
        </linearGradient>
        <linearGradient id="led" x1=".3" y1="0" x2=".7" y2="1">
          <stop stopColor="#77f9ff" />
          <stop offset=".55" stopColor="#67a8ff" />
          <stop offset="1" stopColor="#aa8bff" />
        </linearGradient>
        <radialGradient id="shine">
          <stop stopColor="#298fff" stopOpacity=".8" />
          <stop offset="1" stopColor="#256dff" stopOpacity="0" />
        </radialGradient>
        <filter id="soft" x="-50%" y="-80%" width="200%" height="260%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <g id="cube" stroke="#cbfaff" strokeWidth=".9" strokeLinejoin="round">
          <path d="M0-28 30-13 0 2-30-13Z" fill="#77f7ff" />
          <path d="M0 2v34l-30-16v-33Z" fill="#329ffe" />
          <path d="M0 2 30-13v33L0 36Z" fill="url(#glass)" />
          <path d="m-30 20 30-16 30 16M0 4v-32" strokeOpacity=".55" />
        </g>
        <g id="fan">
          <circle r="17.5" fill="#162258" />
          <circle r="16" stroke="url(#led)" strokeWidth="3" />
          {Array.from({ length: 7 }, (_, i) => (
            <path
              key={i}
              d="M0 1Q-11-5-5-13Q-1-15 2-13Q-2-8 2 0Z"
              fill="#657ff2"
              transform={'rotate(' + (i * 360) / 7 + ')'}
            />
          ))}
          <circle r="4" fill="#a6eaff" />
        </g>
      </defs>
      <g opacity=".22" stroke="#b7eafe">
        {Array.from({ length: 16 }, (_, i) => (
          <path key={i} d={`M${i * 60 - 540} 0l660 319M${i * 60 + 60} 0l-660 319`} />
        ))}
      </g>
      <path d="M72 189 325 68l234 111-252 123Z" fill="#0c2797" opacity=".34" filter="url(#soft)" />
      <path d="m72 170 249-121 240 115v15l-248 121L72 185Z" fill="url(#side)" />
      <path d="m313 286 248-122v15L313 300Z" fill="url(#shade)" />
      <path d="m72 170 249-121 240 115-248 122Z" fill="url(#top)" stroke="white" strokeWidth="1.5" />
      <path d="M190 160 333 95l152 70-143 70Z" fill="#436bcc" opacity=".33" filter="url(#soft)" />
      <path d="m216 152 60-27 61 26v7l-59 28-62-28Z" fill="url(#shade)" />
      <path d="m216 152 60-28 61 27-59 29Z" fill="url(#case)" stroke="white" />
      <path d="m254 107 40 19v34l-11 4-32-16Z" fill="url(#shade)" />
      <path d="m254 107 29 16v41l-35-17q6-5 6-40" fill="url(#side)" />
      <g transform="matrix(1 .445 0 1 190 5)">
        <rect x="6" y="-6" width="179" height="114" rx="8" fill="url(#case)" />
        <rect x="3" y="-3" width="180" height="114" rx="7" fill="#9db7e9" />
        <rect width="180" height="114" rx="7" fill="#101c4d" stroke="#7a98ce" strokeWidth="1.3" />
        <rect x="5" y="5" width="170" height="102" rx="4" fill="url(#display)" />
        <path d="M6 19H174M80 19V106" stroke="#6978d2" strokeWidth=".6" />
        <circle cx="13" cy="12" r="2" fill="#ff938b" />
        <circle cx="20" cy="12" r="2" fill="#ffdf74" />
        <circle cx="27" cy="12" r="2" fill="#62ffcf" />
        {Array.from({ length: 11 }, (_, i) => (
          <g key={i} transform={'translate(12 ' + (28 + i * 6.9) + ')'}>
            <rect width="4" height="2" rx="1" fill="#7086cf" />
            <rect
              x={(i % 4) * 4 + 10}
              width={(i % 3) * 5 + 10}
              height="2.6"
              rx="1.3"
              fill={['#f0a4ff', '#5de1ff', '#88f7dc'][i % 3]}
            />
            <rect
              x={(i % 4) * 4 + (i % 3) * 5 + 24}
              width={(i % 4) * 4 + 8}
              height="2.6"
              rx="1.3"
              fill="#788dff"
            />
          </g>
        ))}
        <ellipse cx="129" cy="65" rx="51" ry="44" fill="url(#shine)" />
        <path
          d="m84 85 40 19 49-24m-85-5 54 26m-42-31 60 27m10-31-60 30m45-34L92 93"
          stroke="#72acff"
          opacity=".4"
          strokeWidth=".8"
        />
        <use href="#cube" transform="translate(128 57) scale(.82)" />
        <circle cx="90" cy="110" r="1" fill="#89c7ff" />
      </g>
      <g transform="translate(385 86)">
        <path d="M6 104l71-35 56 27-71 35Z" fill="#405eaf" opacity=".38" filter="url(#soft)" />
        <path d="M0 0 72-34l51 23-71 36Z" fill="#fff" />
        <path d="M52 25 123-11v101l-71 35Z" fill="url(#shade)" />
        <path d="m58 29 59-30v87l-59 29Z" fill="#435894" />
        <path d="m59 30 57-29v30L59 99Z" fill="#6882c2" />
        <g transform="matrix(.85 -.42 0 1 86 45)">
          <use href="#fan" />
        </g>
        <path d="m65 89 44-22v12l-44 22Z" fill="#243876" />
        <path d="m69 93 37-19" stroke="#75edff" strokeWidth="2" />
        <path d="m0 0 52 25v100L0 100Z" fill="url(#case)" />
        <g transform="matrix(.97 .46 0 1 6 12)">
          <rect width="41" height="82" rx="6" fill="#213675" />
          <use href="#fan" x="20.5" y="21" />
          <use href="#fan" x="20.5" y="60" />
        </g>
        <ellipse cx="27" cy="17" rx="4.5" ry="2" fill="#498aff" />
      </g>
      <g transform="matrix(1 .47 -1 .46 206 173)">
        <rect y="8" width="112" height="42" rx="5" fill="#4163a1" opacity=".3" filter="url(#soft)" />
        <rect y="5" width="112" height="42" rx="5" fill="#809acd" />
        <rect width="112" height="42" rx="5" fill="#fff" />
        {Array.from({ length: 4 }, (_, r) => (
          <g key={r} transform={'translate(4 ' + (4 + r * 9) + ')'}>
            {Array.from({ length: 13 }, (_, i) => (
              <rect
                key={i}
                x={i * 8}
                width="6.6"
                height="6.6"
                rx="1.4"
                fill={i === 12 ? '#558bff' : '#b6caf0'}
              />
            ))}
          </g>
        ))}
        <rect x="34" y="31" width="45" height="7" rx="1" fill="#89abea" />
      </g>
      <g transform="translate(326 224) rotate(-23)">
        <ellipse cy="5" rx="19" ry="11" fill="#7299e3" opacity=".65" filter="url(#soft)" />
        <ellipse rx="18" ry="11" fill="url(#side)" />
        <ellipse cy="-3" rx="18" ry="10" fill="url(#case)" />
        <path d="M-16-6h13" stroke="#7e9ed6" />
        <path d="M-12-6h5" stroke="#477ff5" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="matrix(1 -.44 0 1 91 93)">
        <rect x="-3" y="1" width="59" height="47" rx="8" fill="#0d43d3" />
        <rect width="59" height="47" rx="8" fill="url(#glass)" stroke="#baedff" />
        <path
          d="m19 15-9 8 9 8m21-16 9 8-9 8M33 10l-7 27"
          stroke="#fff"
          strokeWidth="3.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      <use href="#cube" transform="translate(412 34) scale(.43)" />
      <use href="#cube" transform="translate(540 77) scale(.31)" />
      <use href="#cube" transform="translate(62 134) scale(.23)" />
      <path
        d="M149 33v14m-7-7h14m377 55v14m-7-7h14M348 30v10m-5-5h10"
        stroke="white"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  )
}
