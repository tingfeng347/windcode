import { WindcodeLogo } from '@/components/common/WindcodeLogo'

/** Compact Windcode brand vector path preserved for CSS mask tokens. */
export const DSH_MARK_VIEWBOX = '0 0 24 24'
export const DSH_MARK_PATH = 'M3 5L8 19L12 10L16 19L21 5'

export function DshMark({ size = 18 }: { size?: number }) {
  return (
    <span className="dvw-dsh-mark inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <WindcodeLogo className="h-full w-full" />
    </span>
  )
}
