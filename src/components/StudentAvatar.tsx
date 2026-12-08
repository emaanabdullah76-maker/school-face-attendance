import React, { useEffect, useState } from 'react';

interface StudentAvatarProps {
  name: string;
  avatarUrl?: string;
  sizeClass?: string;
  borderClass?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ST';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const StudentAvatar: React.FC<StudentAvatarProps> = ({
  name,
  avatarUrl,
  sizeClass = 'w-12 h-12',
  borderClass = 'border border-slate-200',
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [avatarUrl]);

  const showImage = Boolean(avatarUrl) && !hasError;

  return (
    <div
      role="img"
      aria-label={`Student avatar of ${name}`}
      className={`${sizeClass} rounded-full overflow-hidden ${borderClass} bg-slate-100 shrink-0 flex items-center justify-center`}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="font-label text-xs font-semibold text-blue-800 bg-blue-50 w-full h-full flex items-center justify-center select-none">
          {getInitials(name)}
        </span>
      )}
    </div>
  );
};
