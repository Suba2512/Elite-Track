import test from 'node:test';
import assert from 'node:assert/strict';
import { getNameInitial, getUserUploadedAvatarUrl } from './avatarUtils';

test('only accepts public URLs from the user-avatars storage bucket', () => {
  const uploadedUrl = 'https://project.supabase.co/storage/v1/object/public/user-avatars/user-1/avatar';
  assert.equal(getUserUploadedAvatarUrl(uploadedUrl), uploadedUrl);
  assert.equal(getUserUploadedAvatarUrl('https://googleusercontent.com/profile-photo'), '');
  assert.equal(getUserUploadedAvatarUrl('data:image/png;base64,abc'), '');
});

test('uses the first non-space name character and a safe fallback', () => {
  assert.equal(getNameInitial('  maya rao'), 'M');
  assert.equal(getNameInitial(''), 'U');
});
