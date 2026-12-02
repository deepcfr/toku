import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const surfaceBeforeClasses =
  "relative isolate transition-[color,background-color,border-color,box-shadow,outline-color,outline-offset] duration-150 ease-out before:pointer-events-none before:absolute before:-z-10 before:rounded-[inherit] motion-reduce:before:transition-none active:not-aria-[haspopup]:before:scale-[0.985] data-pressed:not-aria-[haspopup]:before:scale-[0.985] [&.w-full]:motion-safe:active:not-aria-[haspopup]:before:scale-[0.997_0.985] [&.w-full]:motion-safe:data-pressed:not-aria-[haspopup]:before:scale-[0.997_0.985] motion-reduce:active:before:scale-100 motion-reduce:data-pressed:before:scale-100";

const raisedShellClasses = `${surfaceBeforeClasses} t-raise before:transition-[scale,background-color,box-shadow] before:duration-(--raise-duration) before:ease-(--raise-ease)`;

const raisedVariantClasses = `${raisedShellClasses} before:inset-px before:border-0`;

const lightRaisedVariantClasses = `${raisedShellClasses} before:inset-0 before:border before:border-transparent`;

const flatVariantClasses = `${surfaceBeforeClasses} before:inset-0 before:border before:border-transparent before:transition-[scale,background-color,border-color] before:duration-150 before:ease-out`;

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border-0 bg-clip-padding text-sm font-medium whitespace-nowrap outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: `${raisedVariantClasses} text-primary-foreground`,
        outline: `${lightRaisedVariantClasses} t-raise-outline text-foreground focus-visible:[--raise-border:var(--ring)] aria-expanded:[--raise-bg:var(--muted)] aria-invalid:[--raise-border:var(--destructive)]`,
        secondary: `${lightRaisedVariantClasses} t-raise-secondary text-secondary-foreground focus-visible:[--raise-border:var(--ring)] aria-expanded:text-secondary-foreground aria-expanded:[--raise-bg:var(--secondary)]`,
        ghost: `${flatVariantClasses} text-foreground hover:before:bg-muted aria-expanded:before:bg-muted`,
        destructive: `${raisedVariantClasses} t-raise-destructive text-destructive-foreground focus-visible:ring-destructive/40`,
        link: "text-primary underline-offset-4 transition-colors duration-150 hover:underline",
        push: "t-push relative isolate text-foreground before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:rounded-[inherit] before:border-[0.5px] before:border-(color:--push-face) before:bg-background before:shadow-[inset_0_1px_0_0_var(--push-sheen)] before:transition-[background-color,border-color] before:duration-150 before:ease-out hover:before:bg-muted aria-expanded:before:bg-muted motion-reduce:before:transition-none shadow-[0_var(--push-lift)_0_0_var(--push-face),0_7px_8px_-6px_var(--push-cast)] hover:-translate-y-(--push-hover) hover:shadow-[0_calc(var(--push-lift)_+_var(--push-hover))_0_0_var(--push-face),0_9px_11px_-7px_var(--push-cast)] active:translate-y-(--push-travel) active:shadow-[0_calc(var(--push-lift)_-_var(--push-travel))_0_0_var(--push-face),0_2px_3px_-2px_var(--push-cast)] data-pressed:translate-y-(--push-travel) data-pressed:shadow-[0_calc(var(--push-lift)_-_var(--push-travel))_0_0_var(--push-face),0_2px_3px_-2px_var(--push-cast)]",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant ?? "default"}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
