import files from "./files.svg"

export function Calendar({ date }: { date: string }) {
  const day = new Date(date)
  const month = day.toLocaleDateString("en-US", { timeZone: "UTC", month: "long" })
  return <div className="paperCalendar" aria-hidden="true">
    <div className="calendarPage" key={date}>
      <b>{month}</b><span>{day.getUTCDate()}</span><small>{day.getUTCFullYear()}</small>
    </div>
    <i/><i/>
  </div>
}

// Both portraits stay in place as the approval mark moves between them.
export function Handoff({ approver }: { approver: string }) {
  return <svg className={"portraits " + approver} aria-hidden="true" viewBox="0 0 290 118" fill="#fff9e7" stroke="#27241f" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <path d="M0 0V4" strokeWidth="1.4"/>
      </pattern>
    </defs>
    <path d="M75 70Q142 16 218 70" strokeDasharray="3 6" fill="none" strokeWidth="1.6"/>
    <g className="priyaFace" transform="translate(8 0)">
      <path fill="#26241e" d="M7 94C24 84 5 40 39 32C85 14 74 76 92 90Q66 109 7 94Z"/>
      <circle cx="24" cy="36" r="13" fill="#28251f"/>
      <path fill="#ff773f" d="M15 104Q16 82 45 80Q78 79 82 104Z"/>
      <path d="M39 69V83L48 92L57 82V69"/>
      <path d="M28 52Q44 52 53 36Q57 44 68 49V58Q77 56 72 63L67 66Q64 81 50 81Q33 80 30 66Q21 63 23 57Q24 55 28 58Z"/>
      <path d="M44 69Q49 73 54 69M52 58L53 63H50M35 53L42 52M56 52L62 53" fill="none" strokeWidth="1.5"/>
      <path d="M40 58V59M59 58V59" strokeWidth="3.4"/>
      <circle cx="28" cy="68" r="3" fill="#ff652d"/>
      <path d="M20 37Q18 31 25 29M15 78Q20 67 18 59" stroke="#fff9e7" strokeWidth="1.2" fill="none"/>
      <path d="M34 87L39 103M58 87L53 103" fill="none"/>
    </g>
    <g className="marcoFace" transform="translate(185 0)">
      <path d="M15 104Q16 83 45 81Q80 80 83 104Z" fill="#ff773f"/>
      <path d="M15 104Q16 83 45 81Q80 80 83 104Z" fill="url(#hatch)"/>
      <path d="M39 72V86Q49 96 57 86V70"/>
      <path d="M28 47V56Q19 53 24 63L29 65Q32 82 50 82Q66 82 68 66Q76 61 73 56Q71 54 68 56V42L35 38Z"/>
      <path fill="#27241f" d="M27 55Q16 39 28 35Q32 23 44 30Q51 19 61 29Q76 27 73 42Q77 48 68 56L63 41Q43 48 32 42Z"/>
      <path fill="none" stroke="#fff9e7" strokeWidth="1.2" d="M29 39Q32 31 40 35M50 31Q53 26 58 32"/>
      <path d="M30 64Q48 84 68 63Q68 84 50 84Q33 84 30 64" fill="#27241f"/>
      <circle cx="38" cy="56" r="8"/><circle cx="58" cy="56" r="8"/>
      <path d="M46 55H50M47 59L45 64H49M43 69Q47 72 52 69" fill="none" strokeWidth="1.6"/>
      <path d="M39 55V56M57 55V56" strokeWidth="3.5"/>
    </g>
    <g className="handoffMark">
      <circle cx="88" cy="29" r="17" fill="#27241f"/>
      <circle cx="86" cy="27" r="17" fill="#ff6a32"/>
      <path d="M78 27L84 33L94 21" fill="none" strokeWidth="3"/>
    </g>
  </svg>
}

function Policy({ days }: { days: number }) {
  return <g className={days === 30 ? "oldRule" : "newRule"}>
    <path d="M-93-83H64L93-54V80H-93Z" fill="#28251f" transform="translate(4 4)"/>
    <path d="M-93-83H64L93-54V80H-93Z" fill="#fffdf1"/>
    <path d="M64-83V-54H93" fill="#ffcf96"/>
    <path d="M-68-52H5M-68-42H-18M-68 48H48M-68 59H67" fill="none"/>
    <text x="0" y="20" fontFamily="Georgia,serif" fontSize="44" textAnchor="middle" stroke="none" fill="#27241f">{days} days</text>
  </g>
}

export function FileMerge() {
  return <svg className="fileMerge" role="img" aria-label="Two refund notes merge into one approved policy in the UnderStudy file box" viewBox="0 0 540 455" fill="none" stroke="#27241f" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      <clipPath id="boxFront"><path d="M46 210L324 263L500 173V450H46Z"/></clipPath>
    </defs>
    <image className="fileBox" href={files} width="540" height="450"/>
    <g transform="translate(270 201)">
      <Policy days={30}/><Policy days={14}/>
      <g className="repaired">
        <path d="M-120-95H120V95H-120Z" fill="#fffdf1"/>
        <path d="M-100-70H-28M-100-59H-50M38-70H101M48-59H101M-100 60H-57M-100 71H-46M55 66H100"/>
        <path d="M0-95L-8-82L5-71L-6-56L6-45L-7-24L8-5L-9 15L7 30L-7 50L6 64L-8 80L0 95"/>
        <g className="patch">
          {[-36, 36].map(angle => <g key={angle} transform={"rotate(" + angle + ")"}>
            <rect x="-67" y="-17" width="134" height="34" rx="16" fill="#ff693b"/>
            <path d="M-19-16V16M19-16V16" strokeDasharray="2 3" strokeWidth="1.3"/>
            <path d="M-52-6H-25M-57 0H-24M-52 6H-25M26-6H54M27 0H58M26 6H54" strokeDasharray=".2 8" strokeWidth="3.5"/>
          </g>)}
        </g>
      </g>
    </g>
    <image className="fileBox" href={files} clipPath="url(#boxFront)" width="540" height="450"/>
    <g transform="translate(378 114) rotate(-12)">
      <g className="stamp">
        <rect x="-109" y="-34" width="218" height="68" rx="6" fill="#fff9e7" stroke="#b03710" strokeWidth="5"/>
        <rect x="-102" y="-27" width="204" height="54" rx="3" stroke="#b03710" strokeWidth="1.5"/>
        <text y="11" textAnchor="middle" fill="#b03710" stroke="none" fontFamily="Georgia,serif" fontSize="32" fontWeight="bold">APPROVED</text>
      </g>
    </g>
  </svg>
}
