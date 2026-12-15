import React from 'react';

interface QuillMarkProps {
  className?: string;
}

export const QuillMark: React.FC<QuillMarkProps> = ({ className = 'h-4 w-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    {/* Detailed mini feather quill silhouette matching the footer pen */}
    <path
      d="M5.2 18.8 C 6.6 14.3, 9.3 10.1, 13.1 6.3 C 15.8 3.6, 18.9 2.3, 21.6 2 C 21.1 5.1, 19.6 8.3, 17.3 11 L 15.2 11.4 L 16.5 12.4 C 14.7 14.3, 12.6 15.8, 10.1 17 L 9 16.3 L 9.2 17.6 C 7.9 18.3, 6.5 18.7, 5.2 18.8 Z"
      fill="currentColor"
      fillOpacity="0.16"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    {/* Central shaft running cleanly to the nib */}
    <path
      d="M20.6 3 C 16.4 6.2, 11.1 11.6, 4.4 19.6"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
    {/* Tapered writing nib */}
    <path
      d="M4.6 18.5 L 6.1 20 L 2.5 21.8 L 4.6 18.5 Z"
      fill="var(--accent-warm)"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinejoin="round"
    />
  </svg>
);
