// Menus (React Aria): close on Esc, submenus open on hover, keyboard navigation built in.
import { Check, ChevronRight, Search } from 'lucide-react'
import type { ReactElement, ReactNode } from 'react'
import { useState } from 'react'
import {
  Header, Input, Menu as AriaMenu, MenuItem as AriaMenuItem, MenuSection as AriaSection, MenuTrigger, Popover, SearchField, Separator, SubmenuTrigger,
  type MenuItemProps, type Selection,
} from 'react-aria-components'
import { cn } from '@/lib/cn'
import { viewOnlyToast } from './ui'

export const popoverClass = 'min-w-48 overflow-auto rounded-lg border border-line bg-page p-1 text-sm shadow-menu outline-none data-[entering]:animate-fade-up'

// <Menu trigger={<IconButton …/>}> <MenuItem>…</MenuItem> </Menu>
export function Menu({ trigger, children, placement = 'bottom start', label, className, selectionMode, selectedKeys, onSelectionChange, onAction }: {
  trigger: ReactElement
  children: ReactNode
  placement?: 'bottom start' | 'bottom end' | 'top start' | 'top end' | 'right top' | 'bottom'
  label: string
  className?: string
  selectionMode?: 'single' | 'multiple'
  selectedKeys?: Iterable<string>
  onSelectionChange?: (keys: Set<string>) => void
  onAction?: (key: string) => void
}) {
  return (
    <MenuTrigger>
      {trigger}
      <Popover placement={placement} offset={4} className={cn(popoverClass, className)}>
        <AriaMenu aria-label={label} className="outline-none" selectionMode={selectionMode} selectedKeys={selectedKeys}
          onAction={onAction ? (k) => onAction(String(k)) : undefined}
          onSelectionChange={onSelectionChange ? (keys: Selection) => onSelectionChange(new Set(keys === 'all' ? [] : [...keys].map(String))) : undefined}>
          {children}
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  )
}

export function MenuItem({ children, icon, shortcut, viewOnly, className, ...props }: MenuItemProps & { children: ReactNode; icon?: ReactNode; shortcut?: string; viewOnly?: boolean }) {
  return (
    <AriaMenuItem
      {...props}
      onAction={viewOnly ? viewOnlyToast : props.onAction}
      textValue={props.textValue ?? (typeof children === 'string' ? children : undefined)}
      className={cn(
        'group flex h-8 cursor-default items-center gap-2 rounded px-2 text-fg outline-none data-[focused]:bg-surface-2 data-[disabled]:opacity-50',
        viewOnly && 'text-fg-muted',
        typeof className === 'string' ? className : undefined,
      )}
    >
      {(state) => (
        <>
          {state.selectionMode !== 'none' && <Check className={cn('size-4 shrink-0', state.isSelected ? 'opacity-100' : 'opacity-0')} />}
          {icon && <span className="grid size-4 shrink-0 place-items-center text-fg-2 [&>svg]:size-4">{icon}</span>}
          <span className="min-w-0 flex-1 truncate">{children}</span>
          {shortcut && <span className="text-xs text-fg-muted">{shortcut}</span>}
          {state.hasSubmenu && <ChevronRight className="size-4 text-fg-muted" />}
        </>
      )}
    </AriaMenuItem>
  )
}

export function Submenu({ label, icon, children, className }: { label: string; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <SubmenuTrigger delay={120}>
      <MenuItem icon={icon}>{label}</MenuItem>
      <Popover offset={-2} className={cn(popoverClass, className)}>
        <AriaMenu aria-label={label} className="outline-none">{children}</AriaMenu>
      </Popover>
    </SubmenuTrigger>
  )
}

export function MenuSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <AriaSection>
      {title && <Header className="px-2 pt-1.5 pb-1 text-xs font-medium text-fg-muted">{title}</Header>}
      {children}
    </AriaSection>
  )
}

export const MenuSeparator = () => <Separator className="my-1 h-px bg-line" />

// Popover with a search field and a checkable list (User · All, Automation · All, Worker, Creator).
export function SearchableMultiSelect({ trigger, label, options, selected, onChange, clearLabel }: {
  trigger: ReactElement
  label: string
  options: { id: string; label: string; icon?: ReactNode }[]
  selected: string[]
  onChange: (ids: string[]) => void
  clearLabel?: string
}) {
  const [query, setQuery] = useState('')
  const visible = options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()))
  return (
    <MenuTrigger onOpenChange={(open) => !open && setQuery('')}>
      {trigger}
      <Popover placement="bottom start" offset={4} className={cn(popoverClass, 'w-64')}>
        <SearchField aria-label={`Search ${label}`} value={query} onChange={setQuery} autoFocus className="mb-1 flex items-center gap-2 border-b border-line px-2 pb-1.5">
          <Search className="size-4 text-fg-muted" />
          <Input placeholder="Search…" className="h-7 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-muted" />
        </SearchField>
        <AriaMenu aria-label={label} selectionMode="multiple" selectedKeys={selected} className="max-h-72 outline-none"
          onSelectionChange={(keys) => {
            const ids = keys === 'all' ? options.map((o) => o.id) : [...keys].map(String)
            onChange(ids.includes('__clear') ? [] : ids)
          }}>
          {selected.length > 0 && clearLabel ? (
            <AriaSection>
              <AriaMenuItem id="__clear" onAction={() => onChange([])} className="flex h-8 items-center rounded px-2 text-fg-2 outline-none data-[focused]:bg-surface-2">{clearLabel}</AriaMenuItem>
            </AriaSection>
          ) : null}
          <AriaSection>
            {visible.map((o) => <MenuItem key={o.id} id={o.id} icon={o.icon} textValue={o.label}>{o.label}</MenuItem>)}
          </AriaSection>
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  )
}
