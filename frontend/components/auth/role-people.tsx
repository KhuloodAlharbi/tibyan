/**
 * The two people on the role cards, in a few plain lines: the same woman's
 * outline, with one teal sign for the role. Decorative.
 */
function Person({
  className,
  children,
}: {
  className?: string;
  /** The role's sign, drawn around 0,0 */
  children: React.ReactNode;
}) {
  return (
    <svg
      viewBox="25 22 250 198"
      preserveAspectRatio="xMidYMax meet"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={className}
    >
      {/* Headscarf, the face left empty, and its end laid across */}
      <path d="M118 116c-6-10-9-22-9-37 0-27 16-45 41-45s41 18 41 45c0 15-3 27-9 37" />
      <path d="M150 54c-16 0-25 12-25 29 0 20 11 35 25 35s25-15 25-35c0-17-9-29-25-29z" />
      <path d="M182 116c-6 22-30 36-72 38M118 116c3 10 10 18 20 24M124 153c-3 20-3 42 1 67M144 149c-3 22-3 45 1 71" />
      {/* Shoulders */}
      <path d="M118 116c-1 14-8 22-22 30-20 11-29 34-31 74M182 116c1 14 8 22 22 30 20 11 29 34 31 74" />
      <g transform="translate(204 178)" className="text-brand-teal">
        {children}
      </g>
    </svg>
  );
}

/** With a document */
export function EmployeePerson({ className }: { className?: string }) {
  return (
    <Person className={className}>
      <path
        d="M-22-30h30l16 16v44h-46z"
        className="fill-brand-navy"
        strokeWidth="2.5"
      />
      <path d="M8-30v16h16M-11 2h24M-11 14h16" strokeWidth="2.5" />
    </Person>
  );
}

/** With a shield */
export function OfficerPerson({ className }: { className?: string }) {
  return (
    <Person className={className}>
      <path
        d="m0-33 27 9v22c0 19-14 30-27 36-13-6-27-17-27-36v-22z"
        className="fill-brand-navy"
        strokeWidth="2.5"
      />
      <path d="m-11 0 8 8 15-17" strokeWidth="2.5" />
    </Person>
  );
}
