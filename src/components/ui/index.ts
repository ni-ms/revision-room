/**
 * UI primitives — correct-by-default, built on Base UI (@base-ui/react) and
 * styled entirely with the app's semantic theme tokens. These are yours:
 * restyle or delete them freely. Build app-specific components alongside them.
 *
 * The look comes from the token values in `styles.css` / `themes.css`
 * (colors, `--radius`, shadows) — change those to change the app, without
 * touching these files.
 *
 * @example
 * import { Button, Dialog, Select, useToast } from '../components/ui'
 */

/* Utility */
export { cn } from '@/lib/utils'

/* Form */
export { Button, buttonVariants, type ButtonProps } from './interaction/Button'
export { Input } from './forms/Input'
export { Textarea } from './forms/Textarea'
export { SearchInput } from './forms/SearchInput'
export {
  Select, SelectGroup, SelectValue, SelectTrigger, SelectContent,
  SelectLabel, SelectItem, SelectSeparator,
} from './forms/Select'
export { Checkbox } from './forms/Checkbox'
export { Switch } from './forms/Switch'
export { Label } from './forms/Label'

/* Layout */
export { Tabs, TabsList, TabsTrigger, TabsContent } from './interaction/Tabs'

/* Data display */
export { Badge, type BadgeProps } from './display/Badge'
export { Avatar, AvatarImage, AvatarFallback } from './display/Avatar'
export { EmptyState } from './display/EmptyState'

/* Feedback */
export { ToastProvider, useToast } from './display/Toast'

/* Overlay — `Modal` for simple controlled dialogs; the `Dialog` family for
 * triggers, nesting, and custom composition. */
export {
  Dialog, DialogPortal, DialogOverlay, DialogTrigger, DialogClose,
  DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription,
} from './overlays/Dialog'
export { Modal, ConfirmModal } from './overlays/Modal'
export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './overlays/Tooltip'
export { Popover, PopoverTrigger, PopoverContent, PopoverClose } from './overlays/Popover'
