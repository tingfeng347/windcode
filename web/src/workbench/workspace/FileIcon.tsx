import { workbenchAssetUrl } from '../transport/api.ts'

/** Colorful vscode-icons glyph for an explorer entry or editor tab, resolved by workbench-host. */
export function FileIcon({ name, directory = false, expanded = false, size = 16, className = 'dvw-file-icon' }: { name: string; directory?: boolean; expanded?: boolean; size?: number; className?: string }) {
  const kind = directory ? (expanded ? 'dir-open' : 'dir') : 'file'
  return <img className={className} src={workbenchAssetUrl(`/dsh-vscode/icon?name=${encodeURIComponent(name)}&kind=${kind}`)} width={size} height={size} alt="" draggable={false}/>
}
