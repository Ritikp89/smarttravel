const test = require('node:test');
const assert = require('node:assert/strict');
const { sanitizeProfileUpdates } = require('../controllers/authController');

test('profile updates trim text and only accept profile fields with HTTPS image URLs', () => {
  assert.deepEqual(
    sanitizeProfileUpdates({
      name: '  Asha Traveler  ',
      bio: '  Finding quiet corners of the world.  ',
      avatarUrl: 'https://images.example.com/asha.jpg',
      coverImageUrl: '',
      role: 'admin',
      email: 'other@example.com',
    }),
    {
      name: 'Asha Traveler',
      bio: 'Finding quiet corners of the world.',
      avatarUrl: 'https://images.example.com/asha.jpg',
      coverImageUrl: '',
    }
  );
});

test('profile updates reject unsafe image URLs and oversized biography text', () => {
  assert.throws(
    () => sanitizeProfileUpdates({ avatarUrl: 'http://images.example.com/avatar.jpg' }),
    { statusCode: 400, message: 'Profile image URLs must be valid HTTPS URLs' }
  );
  assert.throws(
    () => sanitizeProfileUpdates({ coverImageUrl: 'https://user:pass@images.example.com/cover.jpg' }),
    { statusCode: 400, message: 'Profile image URLs must be valid HTTPS URLs' }
  );
  assert.throws(
    () => sanitizeProfileUpdates({ bio: 'x'.repeat(241) }),
    { statusCode: 400, message: 'Biography must be 240 characters or fewer' }
  );
});
