/** Compact monochrome Windcode mark matching VS Code Activity Bar codicons. */
export const DSH_MARK_VIEWBOX = '0 0 24 24'
export const DSH_MARK_PATH = 'M4 7.5L7.8 17.2L12 9.8L16.2 17.2L20 7.5'

export function DshMark({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="dvw-dsh-mark"
      width={size}
      height={size}
      viewBox={DSH_MARK_VIEWBOX}
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4.5 5H9.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d="M14.5 19H19.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity="0.55"
      />
      <path
        d={DSH_MARK_PATH}
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
