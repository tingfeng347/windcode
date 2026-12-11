import { useId } from 'react'

interface WindcodeLogoProps {
  className?: string
  title?: string
}

export function WindcodeLogo({ className, title = 'Windcode' }: WindcodeLogoProps) {
  const uid = useId().replace(/:/g, '')
  const bgId = `${uid}-bg`
  const rimId = `${uid}-rim`
  const mainId = `${uid}-main`
  const hiId = `${uid}-hi`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 512 512"
      role="img"
      aria-label={title}
      className={className}
    >
      <title>{title}</title>
      <defs>
        <linearGradient id={bgId} x1="64" y1="24" x2="448" y2="488" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#172540" />
          <stop offset="0.55" stopColor="#101A30" />
          <stop offset="1" stopColor="#0B1220" />
        </linearGradient>
        <linearGradient id={rimId} x1="256" y1="24" x2="256" y2="488" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.18" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id={mainId} x1="112" y1="156" x2="400" y2="360" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7DD3FC" />
          <stop offset="0.52" stopColor="#4176E6" />
          <stop offset="1" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id={hiId} x1="120" y1="164" x2="360" y2="300" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#BAE6FD" />
          <stop offset="1" stopColor="#60A5FA" />
        </linearGradient>
      </defs>

      <rect x="24" y="24" width="464" height="464" rx="112" fill={`url(#${bgId})`} />
      <rect
        x="26"
        y="26"
        width="460"
        height="460"
        rx="110"
        fill="none"
        stroke={`url(#${rimId})`}
        strokeWidth="4"
      />

      <path
        d="M120 156H212"
        fill="none"
        stroke={`url(#${hiId})`}
        strokeWidth="18"
        strokeLinecap="round"
        opacity="0.45"
      />
      <path
        d="M300 356H392"
        fill="none"
        stroke={`url(#${mainId})`}
        strokeWidth="18"
        strokeLinecap="round"
        opacity="0.45"
      />

      <path
        d="M116 176L176 344L256 212L336 344L396 176"
        fill="none"
        stroke={`url(#${mainId})`}
        strokeWidth="44"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M116 176L176 344L256 212"
        fill="none"
        stroke={`url(#${hiId})`}
        strokeWidth="20"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.72"
      />
    </svg>
  )
}
