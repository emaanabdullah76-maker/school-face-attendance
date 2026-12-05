import React from 'react';

interface OakridgeShieldLogoProps {
  size?: 'sm' | 'md';
}

export const OakridgeShieldLogo: React.FC<OakridgeShieldLogoProps> = ({ size = 'md' }) => {
  const boxClass = size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  return (
    <div
      className={`${boxClass} rounded-md bg-light-primary flex items-center justify-center shrink-0 shadow-sm`}
      aria-hidden="true"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M12 2.5L4 6V11.5C4 16.45 7.41 21.04 12 22.25C16.59 21.04 20 16.45 20 11.5V6L12 2.5Z"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        <path
          d="M9 12L11 14L15.5 9.5"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};
