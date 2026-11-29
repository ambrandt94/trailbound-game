export const DEV_PAGES_HOST: string;

export const DEV_PACK_URL: string;

export function isCloudWorkspace(cwd: string): boolean;

export function deploymentBlockedReason(
  env: Record<string, string | undefined>,
  cwd?: string,
): string | null;

export function accessAllowsDeploy(status: number): boolean;

export function pagesAccessStatus(
  url: string,
  fetchImpl?: (url: string, init?: RequestInit) => Promise<{ status: number }>,
): Promise<number>;

export function demoPackRefusal(
  env: Record<string, string | undefined>,
  animUrl: string | null | undefined,
): string | null;

export function packRedirectAllows(status: number, location: string | null | undefined): boolean;

export function pagesPackStatus(
  url: string,
  fetchImpl?: (
    url: string,
    init?: RequestInit,
  ) => Promise<{ status: number; headers?: { get(name: string): string | null } }>,
): Promise<{ status: number; location: string }>;

export function parseEnvFile(text: string): Record<string, string>;

export function readAnimUrl(options: {
  env: Record<string, string | undefined>;
  files: string[];
}): string;

export function envFilesFor(root: string, flavor: 'dev' | 'demo'): string[];
