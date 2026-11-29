export const DEV_PAGES_HOST: string;

export function deploymentBlockedReason(env: Record<string, string | undefined>): string | null;

export function accessAllowsDeploy(status: number): boolean;

export function pagesAccessStatus(
  url: string,
  fetchImpl?: (url: string, init?: RequestInit) => Promise<{ status: number }>,
): Promise<number>;

export function animUrlWarning(value: string | null | undefined): string | null;

export function parseEnvFile(text: string): Record<string, string>;

export function readAnimUrl(options: {
  env: Record<string, string | undefined>;
  files: string[];
}): string;

export function envFilesFor(root: string, flavor: 'dev' | 'demo'): string[];
