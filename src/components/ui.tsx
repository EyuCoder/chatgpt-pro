import { AlertDialog, AlertDialogBackdrop, AlertDialogClose, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from '@ui-sdk/react/alert-dialog';
import { Button as BaseButton } from '@ui-sdk/react/button';
import { Checkbox as BaseCheckbox, CheckboxIndicator } from '@ui-sdk/react/checkbox';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from '@ui-sdk/react/dialog';
import { FileInput, FileInputTrigger } from '@ui-sdk/react/file-input';
import { Input as BaseInput } from '@ui-sdk/react/input';
import { Switch as BaseSwitch, SwitchThumb } from '@ui-sdk/react/switch';
import { Textarea as BaseTextarea } from '@ui-sdk/react/textarea';
import { Toast, ToastClose, ToastDescription, ToastRegion, ToastTitle } from '@ui-sdk/react/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip';
import { Check, ChevronRight, X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

type Styled<T> = Omit<T, 'className'> & { className?: string };
const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

const LOOKS = { main: 'btn-main', quiet: 'btn-quiet', danger: 'btn-danger', bare: '' };

export function Button({ look = 'quiet', className, ...props }: Styled<ComponentProps<typeof BaseButton>> & { look?: keyof typeof LOOKS }) {
  return <BaseButton className={cx(LOOKS[look], className)} {...props} />;
}

export function IconButton({ label, side = 'top', ...props }: ComponentProps<typeof Button> & { label: string; side?: 'top' | 'right' | 'bottom' }) {
  return (
    <Tooltip delay={400}>
      <TooltipTrigger render={<Button aria-label={label} focusableWhenDisabled {...props} />} />
      <TooltipContent side={side} sideOffset={6} className="tip">{label}</TooltipContent>
    </Tooltip>
  );
}

export function Input({ className, ...props }: Styled<ComponentProps<typeof BaseInput>>) {
  return <BaseInput className={cx('field', className)} {...props} />;
}

export function Textarea({ className, ...props }: Styled<ComponentProps<typeof BaseTextarea>>) {
  return <BaseTextarea className={cx('field', className)} {...props} />;
}

// Not PasswordInput: browsers offer to save a password field as a login and sync it to the user's account.
export function SecretInput(props: Styled<ComponentProps<typeof BaseInput>>) {
  return (
    <Input {...props} type="text" className="secret" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
      data-agent-secret="" data-1p-ignore="" data-lpignore="true" data-bwignore="" />
  );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <BaseCheckbox checked={checked} onCheckedChange={(v) => onChange(v === true)} className="grid size-5 shrink-0 place-items-center rounded border border-line bg-page data-checked:border-action data-checked:bg-action data-checked:text-action-ink">
        <CheckboxIndicator><Check size={14} strokeWidth={3} aria-hidden /></CheckboxIndicator>
      </BaseCheckbox>
      {children}
    </label>
  );
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; 'aria-labelledby'?: string; 'aria-describedby'?: string }) {
  const { checked, onChange, ...rest } = props;
  return (
    <BaseSwitch {...rest} checked={checked} onCheckedChange={(v) => onChange(v)} className="flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-line p-0.5 transition-colors data-checked:bg-action motion-reduce:transition-none">
      <SwitchThumb className="size-4 rounded-full bg-white shadow-sm transition-transform data-checked:translate-x-4 motion-reduce:transition-none" />
    </BaseSwitch>
  );
}

export function Modal({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogBackdrop className="overlay" />
      <DialogContent
        initialFocus={() => document.querySelector<HTMLElement>('[data-slot="dialog-content"] [data-autofocus]')}
        className="popin fixed inset-0 m-auto flex h-fit max-h-[85dvh] w-[min(40rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl bg-surface text-ink shadow-2xl">
        <header className="flex items-center justify-between px-5 pt-4 pb-3">
          <DialogTitle className="text-lg font-semibold">{title}</DialogTitle>
          <DialogClose aria-label="Close" className="btn-quiet"><X size={18} /></DialogClose>
        </header>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function Confirm({ open, title, children, action, warning, onConfirm, onClose }: {
  open: boolean;
  title: string;
  children: ReactNode;
  action: string;
  warning: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next, details) => {
        if (next) return;
        if (details.returnValue === 'confirm') onConfirm();
        onClose();
      }}>
      <AlertDialogBackdrop className="overlay" />
      <AlertDialogContent className="popin fixed inset-0 m-auto h-fit w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-surface p-5 text-ink shadow-2xl">
        <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
        <AlertDialogDescription className="mt-1 text-muted">{children}</AlertDialogDescription>
        <div className="mt-5 flex justify-end gap-2">
          <AlertDialogClose className="btn-quiet px-3 py-2">Cancel</AlertDialogClose>
          <AlertDialogClose value="confirm" data-agent-confirm={warning} className="btn-danger">{action}</AlertDialogClose>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Disclosure({ label, open, onToggle, className, panelClass, children }: {
  label: ReactNode;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  className?: string;
  panelClass?: string;
  children: ReactNode;
}) {
  return (
    <Collapsible open={open} onOpenChange={(next) => onToggle?.(next)}>
      <CollapsibleTrigger className={cx('group/disclose flex min-w-0 cursor-pointer items-center gap-2 text-left', className)}>
        <ChevronRight size={15} aria-hidden className="shrink-0 text-muted transition-transform group-data-open/disclose:rotate-90 motion-reduce:transition-none" />
        {label}
      </CollapsibleTrigger>
      <CollapsiblePanel className="fold"><div className={panelClass}>{children}</div></CollapsiblePanel>
    </Collapsible>
  );
}

export function FileButton({ label, accept, onFiles, children, icon }: {
  label: string;
  accept?: string[];
  onFiles: (files: File[]) => void;
  children: ReactNode;
  icon?: boolean;
}) {
  const trigger = <FileInputTrigger aria-label={icon ? label : undefined} className={cx('btn-quiet', icon && 'size-9 !p-0')}>{children}</FileInputTrigger>;
  return (
    <FileInput multiple accept={accept} value={[]} onValueChange={(_, { added }) => added.length && onFiles([...added])}>
      {icon ? (
        <Tooltip delay={400}>
          <TooltipTrigger render={trigger} />
          <TooltipContent sideOffset={6} className="tip">{label}</TooltipContent>
        </Tooltip>
      ) : trigger}
    </FileInput>
  );
}

export function Toasts() {
  return (
    <ToastRegion side="top" align="center" className="toasts">
      {() => (
        <Toast className="toast">
          <div className="min-w-0 flex-1">
            <ToastTitle className="font-medium" />
            <ToastDescription className="text-sm text-muted" />
          </div>
          <ToastClose aria-label="Dismiss" className="btn-quiet"><X size={15} /></ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}
