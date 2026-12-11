"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { CaretDownIcon, CheckIcon } from "@phosphor-icons/react";

export type SelectMenuOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

/** Liquid-glass dropdown menu matching the workspace project and viewport pickers. */
export default function SelectMenu({
  id,
  ariaLabel,
  ariaLabelledBy,
  menuLabel,
  value,
  placeholder = "Choose an option",
  options,
  disabled = false,
  className,
  leadingIcon,
  onChange,
}: {
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  menuLabel: string;
  value: string;
  placeholder?: string;
  options: readonly SelectMenuOption[];
  disabled?: boolean;
  className?: string;
  leadingIcon?: ReactNode;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const generatedId = useId();
  const menuId = id ?? `${generatedId}-menu`;
  const pickerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = options.find(option => option.value === value);
  const enabledIndices = options
    .map((option, index) => (option.disabled ? -1 : index))
    .filter(index => index >= 0);
  const isDisabled = disabled || enabledIndices.length === 0;
  const visibleMenu = open && !isDisabled;

  useEffect(() => {
    if (!visibleMenu) return;
    const selectedIndex = options.findIndex(option => option.value === value && !option.disabled);
    const firstEnabledIndex = options.findIndex(option => !option.disabled);
    const focusIndex = selectedIndex >= 0 ? selectedIndex : firstEnabledIndex;
    const focusTarget = focusIndex >= 0 ? optionRefs.current[focusIndex] : null;
    focusTarget?.focus({ preventScroll: true });
    focusTarget?.scrollIntoView({ block: "nearest" });

    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !pickerRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [visibleMenu, value, options]);

  function closeAndFocus() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveFocus(currentIndex: number, step: 1 | -1 | "first" | "last") {
    if (enabledIndices.length === 0) return;
    let targetIndex = enabledIndices[0];
    if (step === "last") {
      targetIndex = enabledIndices[enabledIndices.length - 1];
    } else if (step !== "first") {
      const currentPos = Math.max(0, enabledIndices.indexOf(currentIndex));
      targetIndex = enabledIndices[(currentPos + step + enabledIndices.length) % enabledIndices.length];
    }
    const target = optionRefs.current[targetIndex];
    target?.focus();
    target?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div
      className={className ? `workspace-project-picker workspace-select-picker ${className}` : "workspace-project-picker workspace-select-picker"}
      data-open={visibleMenu ? "true" : "false"}
      ref={pickerRef}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="workspace-nav-project-select"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-haspopup="menu"
        aria-expanded={visibleMenu}
        aria-controls={menuId}
        disabled={isDisabled}
        onClick={() => setOpen(previous => !previous)}
        onKeyDown={event => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
          if (event.key === "Escape" && visibleMenu) {
            event.preventDefault();
            setOpen(false);
          }
        }}
      >
        {leadingIcon}
        <span
          className={selected ? "workspace-project-name" : "workspace-project-name workspace-select-placeholder"}
          title={selected?.label ?? placeholder}
        >
          {selected?.label ?? placeholder}
        </span>
        <CaretDownIcon className="workspace-project-chevron" size={14} weight="bold" aria-hidden="true" />
      </button>
      <div id={menuId} className="workspace-project-menu" role="menu" aria-label={menuLabel} aria-hidden={!visibleMenu}>
        {options.map((option, index) => (
          <button
            key={option.value}
            ref={element => { optionRefs.current[index] = element; }}
            type="button"
            role="menuitemradio"
            aria-checked={option.value === value}
            disabled={option.disabled}
            tabIndex={-1}
            title={option.label}
            onClick={() => {
              onChange(option.value);
              closeAndFocus();
            }}
            onKeyDown={event => {
              if (event.key === "Escape") {
                event.preventDefault();
                closeAndFocus();
              } else if (event.key === "Home") {
                event.preventDefault();
                moveFocus(index, "first");
              } else if (event.key === "End") {
                event.preventDefault();
                moveFocus(index, "last");
              } else if (event.key === "ArrowDown") {
                event.preventDefault();
                moveFocus(index, 1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveFocus(index, -1);
              }
            }}
          >
            <span>{option.label}</span>
            {option.value === value && <CheckIcon size={15} weight="bold" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}
