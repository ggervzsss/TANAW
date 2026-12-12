import { Check, ChevronDown, Search } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { tabBarClearance } from "../lib/anchoredPosition";
import { cn } from "../lib/cn";
import { getNextDropdownIndex, shouldShowDropdownSearch, type DropdownKey } from "../lib/dropdown";
import { useIsPhone } from "../lib/media";
import { glide, instant, popIn, popInUp } from "../lib/motion";
import { useExclusivePopupDismissal } from "../lib/popup-dismissal";
import { GlassMorph } from "./GlassMorph";
import { ModalPortal } from "./ModalPortal";

/**
 * A plain string, a [value, label] pair, or an object. `meta` is a short note at the option's right
 * (a code, a count) that the closed field also shows; `description` is a longer explanation shown
 * under the label in the open menu only, wrapping onto a second line when it must.
 */
export type SelectOption = string | readonly [string, string] | { value: string; label: string; meta?: string; description?: string; searchText?: string; disabled?: boolean };

type NormalizedOption = { value: string; label: string; meta?: string; description?: string; searchText?: string; disabled?: boolean };
type MenuPosition = { bottom?: number; left: number; maxHeight: number; top?: number; width: number; transformOrigin: string };

/* Concentric corners: an option's radius is the panel's radius less the space around the list
   (its padding and the panel's 1px edge), and the search field's likewise, so the curves share
   one centre. */
const searchCorners = { "--tanaw-radius-outer": "var(--radius-tanaw-lg)", "--tanaw-inset": "calc(0.5rem + 1px)" } as CSSProperties;
const menuCorners = { "--tanaw-radius-outer": "var(--radius-tanaw-lg)", "--tanaw-inset": "calc(0.375rem + 1px)" } as CSSProperties;

export type SelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** A visible label above the control. Either label or ariaLabel is required. */
  label?: string;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  /** Validation message under the control; also marks it invalid. */
  error?: string;
  /** Marks it invalid without a message (when a Field shows the message). */
  invalid?: boolean;
  /** Ids of elements describing the control. */
  ariaDescribedBy?: string;
  /** Adds a hidden input so the value is posted with a form. */
  name?: string;
  /** Shows a search field once the list reaches searchMinOptions (8 by default). */
  searchable?: boolean;
  searchMinOptions?: number;
  searchPlaceholder?: string;
  /** sm 32px, md 40px. */
  size?: "sm" | "md";
  /** "directory" is the map's glass style; its look comes from the web map stylesheet. */
  variant?: "default" | "directory";
  /**
   * "exclusive": opening this closes other exclusive popups, and an outside click only dismisses
   * (it does not also press what was clicked). "backdrop" (default) uses a transparent overlay.
   */
  dismissal?: "backdrop" | "exclusive";
  /** Tab moves focus back to the trigger instead of onward. */
  restoreFocusOnTab?: boolean;
  /** Lets the app's form-error helper focus this control. */
  focusOnFormError?: boolean;
  /** Phones: the label moves into the control as a muted prefix ("Sort by  Enterprise"), saving its row. */
  inlineLabelOnPhones?: boolean;
  /** Phones: a muted prefix inside the control, for a page that draws its own label above it and hides that label on phones. */
  phonePrefix?: string;
  id?: string;
  className?: string;
  menuClassName?: string;
};

/**
 * A custom select: a combobox trigger and a listbox menu with keyboard support and optional search.
 *
 * On phones the menu is a popover anchored to its field, not a sheet: it grows out of the field
 * (below it, or above when the room is there), as wide as the field and at least 15rem, 12px clear
 * of the screen's edges, with 44px rows and every label and description shown whole. A short list
 * stays compact; a long or searchable one takes up to 26rem of the room beside the field, and it
 * keeps to the part of the screen the on-screen keyboard leaves while the search is typed into.
 */
export function Select({
  value,
  onChange,
  options,
  label,
  ariaLabel,
  placeholder = "Select an option",
  disabled = false,
  required = false,
  error,
  invalid = false,
  ariaDescribedBy,
  name,
  searchable = false,
  searchMinOptions,
  searchPlaceholder = "Search options...",
  size = "md",
  variant = "default",
  dismissal = "backdrop",
  restoreFocusOnTab = false,
  focusOnFormError = false,
  inlineLabelOnPhones = false,
  phonePrefix,
  id,
  className,
  menuClassName,
}: SelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  // Arrow keys move the highlight at once; the pointer lets it glide.
  const [movedByKey, setMovedByKey] = useState(false);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeOptionRef = useRef<HTMLButtonElement | null>(null);
  const listboxId = useId();
  const generatedErrorId = useId();
  // Forms address a named field's message as `${name}-description`.
  const errorId = name ? `${name}-description` : generatedErrorId;
  const normalizedOptions = useMemo(() => options.map(normalizeOption), [options]);
  const hasDescriptions = normalizedOptions.some((option) => Boolean(option.description));
  const searchEnabled = shouldShowDropdownSearch(searchable, normalizedOptions.length, searchMinOptions);
  const filteredOptions = useMemo(() => {
    const query = searchEnabled ? search.trim().toLowerCase() : "";
    if (!query) return normalizedOptions;
    return normalizedOptions.filter((option) => `${option.label} ${option.value} ${option.description ?? ""} ${option.searchText ?? ""}`.toLowerCase().includes(query));
  }, [normalizedOptions, search, searchEnabled]);
  const selectedOption = normalizedOptions.find((option) => option.value === value);
  const safeActiveIndex = Math.min(activeIndex, Math.max(filteredOptions.length - 1, 0));
  const activeOption = filteredOptions[safeActiveIndex];
  const isDirectory = variant === "directory";
  // The map's glass directory keeps its own dropdown; every other select is an anchored popover on phones.
  const onPhone = useIsPhone() && !isDirectory;
  const isInvalid = invalid || Boolean(error);
  const describedBy = [ariaDescribedBy, error ? errorId : undefined].filter(Boolean).join(" ") || undefined;

  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const padding = 12;
    const gap = 6;
    // On a phone the menu keeps to what the on-screen keyboard and the tab bar leave of the screen.
    const view = onPhone ? window.visualViewport : null;
    const viewTop = view ? view.offsetTop : 0;
    const viewBottom = view ? Math.min(view.offsetTop + view.height, window.innerHeight - tabBarClearance(button)) : window.innerHeight;
    const below = viewBottom - rect.bottom - padding - gap;
    const above = rect.top - viewTop - padding - gap;
    // Menu sizes are set for a 16px root and follow the root size, which grows on wide screens.
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    const openUpward = below < (onPhone ? 220 : 180) && above > below;
    const tallest = onPhone ? (searchEnabled || normalizedOptions.length > 8 ? 416 : 360) : searchEnabled ? 340 : 300;
    const maxHeight = Math.min(tallest * rem, Math.max(openUpward ? above : below, onPhone ? 144 : 112));
    const width = Math.min(Math.max(rect.width, (onPhone ? 240 : 176) * rem, hasDescriptions ? 320 * rem : 0), window.innerWidth - padding * 2);
    const left = Math.max(padding, Math.min(rect.left, window.innerWidth - width - padding));
    // A phone menu grows out of the middle of its field; a desktop one drops from its top edge.
    const transformOrigin = onPhone ? `${Math.round(rect.left + rect.width / 2 - left)}px ${openUpward ? "bottom" : "top"}` : openUpward ? "bottom center" : "top center";
    setMenuPosition({ ...(openUpward ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }), left, maxHeight, width, transformOrigin });
  }, [hasDescriptions, normalizedOptions.length, onPhone, searchEnabled]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setIsOpen(false);
    setSearch("");
    setMenuPosition(null);
    if (restoreFocus) window.setTimeout(() => buttonRef.current?.focus(), 0);
  }, []);
  useExclusivePopupDismissal(dismissal === "exclusive" && isOpen, closeMenu, buttonRef, menuRef);

  const openMenu = useCallback(() => {
    if (disabled) return;
    setActiveIndex(Math.max(normalizedOptions.findIndex((option) => option.value === value), 0));
    updateMenuPosition();
    setIsOpen(true);
  }, [disabled, normalizedOptions, updateMenuPosition, value]);

  const selectOption = useCallback(
    (option: NormalizedOption) => {
      if (option.disabled) return;
      onChange(option.value);
      closeMenu(true);
    },
    [closeMenu, onChange],
  );

  useEffect(() => {
    if (!isOpen) return undefined;
    updateMenuPosition();
    const view = onPhone ? window.visualViewport : null;
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    view?.addEventListener("resize", updateMenuPosition);
    view?.addEventListener("scroll", updateMenuPosition);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
      view?.removeEventListener("resize", updateMenuPosition);
      view?.removeEventListener("scroll", updateMenuPosition);
    };
  }, [isOpen, onPhone, updateMenuPosition]);

  useEffect(() => {
    if (isOpen) activeOptionRef.current?.scrollIntoView({ block: "nearest" });
  }, [isOpen, safeActiveIndex]);

  useEffect(() => {
    // A phone menu does not open the on-screen keyboard on its own; the search field is a tap away.
    if (isOpen && (!searchEnabled || onPhone)) menuRef.current?.focus();
  }, [onPhone, isOpen, searchEnabled]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!isOpen && ["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      openMenu();
      return;
    }
    if (!isOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu(true);
      return;
    }
    if (event.key === "Tab") {
      if (restoreFocusOnTab) buttonRef.current?.focus({ preventScroll: true });
      closeMenu();
      return;
    }
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      setMovedByKey(true);
      setActiveIndex((current) => getNextDropdownIndex(current, filteredOptions.length, event.key as DropdownKey));
      return;
    }
    if (event.key === "Enter" || (!searchEnabled && event.key === " ")) {
      event.preventDefault();
      if (activeOption) selectOption(activeOption);
    }
  };

  const triggerClassName = isDirectory
    ? "tanaw-directory-select-trigger flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition duration-150 ease-tanaw-out focus:outline-none"
    : cn(
        "tanaw-select-trigger flex w-full items-center justify-between gap-2 border border-(--tanaw-control-border) bg-(--tanaw-control-bg) text-left font-medium text-(--tanaw-text) transition-[background-color,border-color,box-shadow,color,scale] duration-200 ease-tanaw-out outline-hidden hover:border-(--tanaw-control-border-hover) hover:bg-(--tanaw-control-bg-hover) focus-visible:border-(--tanaw-accent-ink) focus-visible:shadow-(--tanaw-field-ring) active:scale-[0.99] aria-expanded:border-(--tanaw-accent-ink) aria-expanded:bg-(--tanaw-control-bg-focus) aria-expanded:shadow-(--tanaw-field-ring) disabled:cursor-not-allowed disabled:border-transparent disabled:bg-(--tanaw-control-disabled) disabled:opacity-60 motion-reduce:transition-none motion-reduce:active:scale-100",
        size === "sm" ? "min-h-10 rounded-tanaw-sm px-3 py-1.5 text-(length:--tanaw-fs-meta) pointer-coarse:min-h-11" : "min-h-11 rounded-tanaw-md px-3.5 py-2 text-(length:--tanaw-fs-body)",
        isInvalid && "border-(--tanaw-error)",
      );

  return (
    <div data-field-name={name} className={cn("relative min-w-0", className)}>
      {label && (
        <span className={cn("mb-2 block", isDirectory ? "tanaw-directory-select-label text-(length:--tanaw-fs-caption) font-bold tracking-label uppercase" : "text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-text-secondary)", inlineLabelOnPhones && "max-sm:sr-only")}>{label}</span>
      )}
      {name && <input type="hidden" name={name} value={value} />}
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-activedescendant={isOpen && activeOption ? `${listboxId}-${safeActiveIndex}` : undefined}
        aria-controls={listboxId}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-invalid={isInvalid || undefined}
        aria-label={ariaLabel ?? label}
        aria-required={required || undefined}
        aria-describedby={describedBy}
        data-form-error-focus={focusOnFormError ? "" : undefined}
        data-exclusive-popup-trigger={dismissal === "exclusive" ? "" : undefined}
        onClick={() => (isOpen ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
        className={triggerClassName}
      >
        <span className={cn("min-w-0 flex-1 truncate", isDirectory ? "tanaw-directory-select-value text-(length:--tanaw-fs-meta) font-semibold" : !selectedOption && "font-normal text-(--tanaw-text-placeholder)")}>
          {(phonePrefix ?? (inlineLabelOnPhones ? label : undefined)) && (
            <span aria-hidden="true" className="mr-1.5 hidden font-normal text-(--tanaw-text-secondary) max-sm:inline">
              {phonePrefix ?? label}
            </span>
          )}
          {selectedOption?.label ?? placeholder}
        </span>
        <span className="flex max-w-[48%] min-w-0 shrink-0 items-center gap-2">
          {selectedOption?.meta && (
            <span className={cn("min-w-0 truncate", isDirectory ? "tanaw-directory-select-meta rounded-md px-2 py-0.5 font-mono text-(length:--tanaw-fs-caption) font-bold" : "text-(length:--tanaw-fs-caption) font-semibold text-(--tanaw-text-muted) max-sm:text-(--tanaw-text-secondary)")}>{selectedOption.meta}</span>
          )}
          <ChevronDown
            size={size === "sm" ? 15 : 17}
            aria-hidden="true"
            className={cn("tanaw-select-chevron shrink-0", isDirectory ? "tanaw-directory-select-chevron" : "text-(--tanaw-text-muted)", isOpen && "rotate-180")}
          />
        </span>
      </button>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-error)">
          {error}
        </p>
      )}

      <AnimatePresence>
        {isOpen && menuPosition && (
          // On phones the list is a pane of the shared glass that grows out of the field and goes back into it.
          <GlassMorph key="menu" panelRef={menuRef} origin={() => buttonRef.current} radius={16} enabled={onPhone}>
            {(glass, host, present) => (
              <ModalPortal>
                {dismissal === "backdrop" && (present || !host) && <div className="fixed inset-0 z-1500" onPointerDown={() => closeMenu()} />}
                <motion.div
                  ref={menuRef}
                  tabIndex={-1}
                  {...(host ? {} : menuPosition.bottom === undefined ? popIn : popInUp)}
                  style={menuPosition}
                  onKeyDown={handleKeyDown}
                  onPointerDown={(event) => event.stopPropagation()}
                  data-phone-popover={onPhone || undefined}
                  className={cn(
                    "tanaw-dropdown-menu fixed z-1501 flex flex-col overflow-hidden rounded-tanaw-lg shadow-tanaw-dialog outline-none",
                    isDirectory ? "tanaw-directory-select-menu border backdrop-blur-md" : "border border-(--tanaw-border-soft) bg-(--tanaw-surface-raised)",
                    menuClassName,
                    host,
                  )}
                >
                  {glass}
                  {searchEnabled && (
                    <div style={searchCorners} className={cn("shrink-0 border-b p-2", isDirectory ? "tanaw-directory-select-search-shell" : "border-(--tanaw-border-soft)")}>
                      <label
                        className={cn(
                          "tanaw-field relative flex items-center rounded-concentric border",
                          isDirectory
                            ? "tanaw-directory-select-search"
                            : "border-(--tanaw-control-border) bg-(--tanaw-control-bg) transition-[background-color,border-color,box-shadow] duration-200 ease-tanaw-out focus-within:border-(--tanaw-accent-ink) focus-within:bg-(--tanaw-control-bg-focus) focus-within:shadow-(--tanaw-field-ring)",
                        )}
                      >
                        <Search size={15} aria-hidden="true" className={cn("absolute left-3", isDirectory ? "tanaw-directory-select-chevron" : "tanaw-field-icon text-(--tanaw-text-muted)")} />
                        <input
                          autoFocus={!onPhone}
                          type="search"
                          value={search}
                          role="searchbox"
                          aria-controls={listboxId}
                          aria-label={searchPlaceholder}
                          placeholder={searchPlaceholder}
                          onChange={(event) => {
                            setSearch(event.target.value);
                            setActiveIndex(0);
                          }}
                          className={cn(
                            "min-w-0 flex-1 bg-transparent py-2 pr-3 pl-9 text-[0.9375rem] outline-none placeholder:text-(--tanaw-text-placeholder)",
                            isDirectory ? "tanaw-directory-select-value text-(length:--tanaw-fs-meta) font-medium" : "text-(--tanaw-text)",
                          )}
                        />
                      </label>
                    </div>
                  )}
                  <div id={listboxId} role="listbox" aria-label={ariaLabel ?? label ?? "Options"} style={menuCorners} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5">
                    {filteredOptions.map((option, index) => {
                      const selected = option.value === value;
                      const active = index === safeActiveIndex;
                      return (
                        <button
                          key={option.value}
                          id={`${listboxId}-${index}`}
                          ref={active ? activeOptionRef : null}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          aria-disabled={option.disabled || undefined}
                          data-active={active}
                          onClick={() => selectOption(option)}
                          onMouseEnter={() => {
                            setMovedByKey(false);
                            setActiveIndex(index);
                          }}
                          className={cn(
                            "relative isolate flex w-full items-center justify-between gap-3 rounded-concentric px-3 py-2.5 text-left text-[0.9375rem] transition-colors duration-150 pointer-coarse:min-h-11",
                            onPhone && "text-(length:--tanaw-fs-body)",
                            option.disabled && "cursor-not-allowed opacity-50",
                            isDirectory
                              ? active || selected
                                ? "tanaw-directory-select-option--active font-semibold ring-1"
                                : "tanaw-directory-select-option"
                              : selected
                                ? "font-semibold text-(--tanaw-accent-ink)"
                                : active
                                  ? "text-(--tanaw-text)"
                                  : "text-(--tanaw-text-secondary)",
                          )}
                        >
                          {/* The highlight glides to the option under the pointer or the arrow keys instead of jumping. */}
                          {!isDirectory && active && (
                            <motion.span
                              aria-hidden="true"
                              layoutId={`${listboxId}-active`}
                              className="absolute inset-0 -z-10 rounded-concentric bg-(--tanaw-interactive-selected-bg)"
                              transition={movedByKey ? instant : glide}
                            />
                          )}
                          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                            <span className={cn(onPhone ? "leading-snug wrap-anywhere" : "truncate", isDirectory && "text-(length:--tanaw-fs-meta) font-medium")}>{option.label}</span>
                            {option.description && (
                              <span className={cn("text-(length:--tanaw-fs-meta) leading-snug font-normal whitespace-normal text-(--tanaw-text-muted)", !onPhone && "line-clamp-2")}>{option.description}</span>
                            )}
                          </span>
                          <span className="flex max-w-[48%] min-w-0 shrink-0 items-center gap-2">
                            {option.meta && (
                              <span className={cn("min-w-0 truncate", isDirectory ? "tanaw-directory-select-meta rounded-md px-2 py-0.5 font-mono text-(length:--tanaw-fs-caption) font-bold" : "text-(length:--tanaw-fs-caption) text-(--tanaw-text-muted)")}>{option.meta}</span>
                            )}
                            {selected && <Check size={16} aria-hidden="true" className="tanaw-pop-in text-(--tanaw-accent-ink)" />}
                          </span>
                        </button>
                      );
                    })}
                    {filteredOptions.length === 0 && <div className="px-3 py-5 text-center text-(length:--tanaw-fs-meta) font-semibold text-(--tanaw-text-muted)">No matching options</div>}
                  </div>
                </motion.div>
              </ModalPortal>
            )}
          </GlassMorph>
        )}
      </AnimatePresence>
    </div>
  );
}

function normalizeOption(option: SelectOption): NormalizedOption {
  if (typeof option === "string") return { value: option, label: option };
  if (Array.isArray(option)) return { value: option[0], label: option[1] };
  return option as NormalizedOption;
}
