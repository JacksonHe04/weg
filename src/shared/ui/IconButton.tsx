import type { ComponentPropsWithoutRef } from 'react'
import type { LucideIcon } from 'lucide-react'

type Props = Omit<ComponentPropsWithoutRef<'button'>, 'children' | 'type'> & {
  label: string
  icon: LucideIcon
}

export function IconButton({ icon: Icon, label, ...props }: Props) {
  return (
    <button type="button" aria-label={label} {...props}>
      <Icon aria-hidden="true" size={18} strokeWidth={1.85} />
    </button>
  )
}
