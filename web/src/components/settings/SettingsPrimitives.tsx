import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="dvw-set-group">
      <h3 className="dvw-set-group-title">{title}</h3>
      {children}
    </section>
  )
}

export function SettingsRow({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="dvw-set-row">
      <div className="dvw-set-text">
        <span className="dvw-set-title">{title}</span>
        {description !== undefined && <span className="dvw-set-desc">{description}</span>}
      </div>
      <div className="dvw-set-control">{children}</div>
    </div>
  )
}

export function SettingsSwitch({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="dvw-set-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="dvw-set-knob" />
    </button>
  )
}

function Chevron() {
  return (
    <svg
      className="dvw-set-chevron"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6.5 8 10.5 12 6.5" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg
      className="dvw-set-check"
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3.5 8.5 3 3 6-7" />
    </svg>
  )
}

export function SettingsSelector<T extends string>({
  value,
  options,
  label,
  onChange,
}: {
  value: T
  options: readonly (readonly [T, string])[]
  label: string
  onChange: (value: T) => void
}) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [anchor, setAnchor] = useState<{
    right: number
    top?: number
    bottom?: number
    minWidth: number
    maxHeight: number
  }>()
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const items = useRef<Array<HTMLButtonElement | null>>([])
  const menuId = useId()
  const selectedIndex = options.findIndex(([key]) => key === value)

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    const pointer = (event: PointerEvent) => {
      if (event.target instanceof Node && button.current?.contains(event.target)) return
      close()
    }
    const scroll = (event: Event) => {
      if (event.target instanceof Node && menu.current?.contains(event.target)) return
      close()
    }
    window.addEventListener('pointerdown', pointer)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', scroll, true)
    return () => {
      window.removeEventListener('pointerdown', pointer)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', scroll, true)
    }
  }, [open])

  useEffect(() => {
    if (open) items.current[activeIndex]?.focus()
  }, [activeIndex, open])

  const show = (preferredIndex = selectedIndex) => {
    const rect = button.current?.getBoundingClientRect()
    if (!rect) return
    const below = window.innerHeight - rect.bottom - 12
    const above = rect.top - 12
    const useAbove = below < 240 && above > below
    setAnchor({
      right: Math.max(8, window.innerWidth - rect.right),
      ...(useAbove ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      minWidth: Math.max(160, Math.min(rect.width, window.innerWidth - 16)),
      maxHeight: Math.max(96, Math.min(420, useAbove ? above : below)),
    })
    setActiveIndex(preferredIndex >= 0 ? preferredIndex : 0)
    setOpen(true)
  }

  const text = options.find(([key]) => key === value)?.[1] ?? value

  return (
    <>
      <button
        ref={button}
        type="button"
        className="dvw-set-selector"
        aria-label={`${label}：${text}`}
        aria-haspopup="menu"
        aria-controls={open ? menuId : undefined}
        aria-expanded={open}
        onClick={() => {
          if (open) setOpen(false)
          else show()
        }}
        onKeyDown={event => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          if (open) {
            const dir = event.key === 'ArrowDown' ? 1 : -1
            setActiveIndex((activeIndex + dir + options.length) % options.length)
          } else {
            show(event.key === 'ArrowUp' ? options.length - 1 : selectedIndex)
          }
        }}
      >
        <span className="dvw-set-selector-text">{text}</span>
        <Chevron />
      </button>
      {open && anchor && (
        <div
          ref={menu}
          id={menuId}
          className="dvw-set-menu"
          role="menu"
          aria-label={label}
          style={{
            right: anchor.right,
            top: anchor.top,
            bottom: anchor.bottom,
            minWidth: anchor.minWidth,
            maxHeight: anchor.maxHeight,
          }}
          onPointerDown={event => event.stopPropagation()}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.stopPropagation()
              setOpen(false)
              button.current?.focus()
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault()
              const dir = event.key === 'ArrowDown' ? 1 : -1
              setActiveIndex((activeIndex + dir + options.length) % options.length)
            } else if (event.key === 'Tab') {
              setOpen(false)
              button.current?.focus()
            }
          }}
        >
          {options.map(([key, item], index) => (
            <button
              ref={node => {
                items.current[index] = node
              }}
              tabIndex={-1}
              key={key}
              type="button"
              role="menuitemradio"
              aria-checked={value === key}
              data-active={value === key}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => {
                setOpen(false)
                onChange(key)
                queueMicrotask(() => button.current?.focus())
              }}
            >
              <span className="dvw-set-option-label">
                <span className="dvw-set-option-text">{item}</span>
              </span>
              {value === key && <CheckIcon />}
            </button>
          ))}
        </div>
      )}
    </>
  )
}

export function SettingsRange({
  value,
  min,
  max,
  unit,
  label,
  onChange,
}: {
  value: number
  min: number
  max: number
  unit: string
  label: string
  onChange: (value: number) => void
}) {
  const fill = max === min ? 0 : Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))
  return (
    <label
      className="dvw-set-range"
      style={{ '--dvw-set-range-fill': `${fill}%` } as CSSProperties}
    >
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={1}
        value={Math.round(value)}
        onChange={event => onChange(Number(event.target.value))}
      />
      <output>
        {Math.round(value)}
        {unit}
      </output>
    </label>
  )
}

export function SettingsButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button type="button" className="dvw-set-button" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
}

export function SettingsSegmentedControl<T extends string>({
  id,
  label,
  value,
  options,
  disabled = false,
  onChange,
}: {
  id: string
  label: string
  value: T
  options: ReadonlyArray<SegmentedOption<T>>
  disabled?: boolean
  onChange: (next: T) => void
}) {
  const selectedIndex = Math.max(
    0,
    options.findIndex(opt => opt.value === value),
  )

  return (
    <div
      role="tablist"
      aria-label={label}
      className="dsh-seg"
      style={
        {
          '--dsh-seg-count': String(options.length),
          '--dsh-seg-index': String(selectedIndex),
        } as CSSProperties
      }
    >
      <span aria-hidden="true" className="dsh-seg-indicator" />
      {options.map((opt, idx) => {
        const selected = opt.value === value
        return (
          <button
            key={opt.value}
            id={`${id}-${opt.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled || opt.disabled}
            className="dsh-seg-tab"
            onClick={() => {
              if (!selected) onChange(opt.value)
            }}
            onKeyDown={e => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
              e.preventDefault()
              const dir = e.key === 'ArrowRight' ? 1 : -1
              for (let step = 1; step <= options.length; step++) {
                const next = options[(idx + dir * step + options.length) % options.length]
                if (next && !next.disabled) {
                  if (next.value !== value) onChange(next.value)
                  document.getElementById(`${id}-${next.value}`)?.focus()
                  break
                }
              }
            }}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
