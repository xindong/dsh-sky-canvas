/** Release every acquired resource, including when a later initialization step fails. */
export function createDisposalScope() {
  const releases: (() => void | Promise<void>)[] = [];
  let pending: Promise<void> | undefined;
  return {
    defer(release: () => void | Promise<void>) {
      releases.push(release);
    },
    destroy() {
      pending ??= (async () => {
        const errors: unknown[] = [];
        for (const release of releases.reverse()) {
          try {
            await release();
          } catch (error) {
            errors.push(error);
          }
        }
        releases.length = 0;
        if (errors.length) throw new AggregateError(errors, "画布资源释放失败");
      })();
      return pending;
    },
  };
}
