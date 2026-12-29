/**
 * Test double with only the methods a test declares. Calling any other one fails the test, which
 * keeps each test explicit about what the service is allowed to do.
 */
export const fake = <Dependency extends object>(methods: Partial<Dependency> = {}): Dependency =>
  methods as Dependency;
