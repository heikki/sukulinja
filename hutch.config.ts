// Hutch owns the Electrobun build toolchain from 2.x. Else its built-in
// resolver would control the dependencies and write its own hutch.lock, without
// bun.lock. This setting keeps `bun install` and bun.lock as the authority.
export default {
  packageManager: 'bun'
};
