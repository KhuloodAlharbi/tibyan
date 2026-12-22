/**
 * The two people on the role cards, as abstract as they can be: a circle, a
 * few arcs, and one teal sign for the role. Decorative.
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
      <circle cx="150" cy="82" r="30" />
      <path d="M72 220v-8a78 78 0 0 1 156 0v8" />
      <path d="M94 220v-8a56 56 0 0 1 112 0v8" strokeOpacity="0.5" />
      <path d="M116 220v-8a34 34 0 0 1 68 0v8" strokeOpacity="0.25" />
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
