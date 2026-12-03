/**
 * Development manifest key (public key only; PROJECT.md §14.1). It fixes the extension ID
 * whatever folder the unpacked build is loaded from, so stored data and OLLAMA_ORIGINS keep
 * working. The private key stays outside the repository and is never committed.
 */
export const DEV_MANIFEST_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAvb2SNkYQB9FUFrh23c2aSOs0Uh47te+YHJ1T6yeHRUhZ8UGJjYRytCUmCfGTYWCLEc7bPDvauydqi9wjRUjEOfPHtqDm6imeV2FzoFk/fUqRqNNQoCr7ZE2TnRHSjfPMF6ced/7k2ixxZVtvSqpzF8kZyuHaOCpHI2v4/91zk9mZ2WxUgL4IK6Uh4NE3HWqWq4oTQS7FKGz1JfK7lex7HgjXZ1TUnoRbvviyET/Kx7Oqo8svH+GmbOEFLRe/1V7O0B+UvCQ+tcjmL6QY+5kPVbnv0OKu/nIy2i5PumNCZgWJh+YAqu7G00AJWoffNYsAfIBlpJhAWwsnivzU2g/xAQIDAQAB';

/** The ID Chrome derives from DEV_MANIFEST_KEY; Ollama needs it in OLLAMA_ORIGINS. */
export const DEV_EXTENSION_ID = 'jdnmkdcnibgdidmmmjdebfhekcghikme';
