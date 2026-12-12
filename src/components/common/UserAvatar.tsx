import React, { useState } from 'react';
import { getNameInitial, getUserUploadedAvatarUrl } from '../../utils/avatarUtils';

interface UserAvatarProps {
  name: string;
  src?: string;
  className?: string;
  textClassName?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  name,
  src,
  className = '',
  textClassName = '',
}) => {
  const uploadedAvatarUrl = getUserUploadedAvatarUrl(src);
  const [failedUrl, setFailedUrl] = useState('');
  const showImage = Boolean(uploadedAvatarUrl && failedUrl !== uploadedAvatarUrl);

  return (
    <span
      role="img"
      aria-label={`${name || 'User'} profile picture`}
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 ${className}`}
    >
      {showImage ? (
        <img
          src={uploadedAvatarUrl}
          alt=""
          aria-hidden="true"
          className="h-full w-full object-cover"
          onError={() => setFailedUrl(uploadedAvatarUrl)}
        />
      ) : (
        <span aria-hidden="true" className={`font-black ${textClassName}`}>
          {getNameInitial(name)}
        </span>
      )}
    </span>
  );
};
