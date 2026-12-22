export type AppContainer = Record<string, never>;

export type ContainerOverrides = Partial<AppContainer>;

export function createContainer(_overrides: ContainerOverrides = {}): AppContainer {
  return {};
}
