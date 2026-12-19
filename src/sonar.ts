export interface SonarIssue {
  key: string;
  rule: string;
  severity: string;
  component: string;
  line?: number;
  message: string;
  type: string;
}

export interface SonarClientOptions {
  projectKey: string;
  token?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export async function fetchOpenIssues(options: SonarClientOptions): Promise<SonarIssue[]> {
  const baseUrl = options.baseUrl || 'https://sonarcloud.io';
  const url = new URL(`${baseUrl}/api/issues/search`);
  url.searchParams.append('componentKeys', options.projectKey);
  url.searchParams.append('resolved', 'false');
  url.searchParams.append('ps', '100');

  const headers: HeadersInit = {};
  if (options.token) {
    const auth = btoa(`${options.token}:`);
    headers['Authorization'] = `Basic ${auth}`;
  }

  const fetchFn = options.fetchFn || fetch;
  const response = await fetchFn(url.toString(), { headers });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  return (data.issues as any[]).map((issue: any) => ({
    key: issue.key,
    rule: issue.rule,
    severity: issue.severity,
    component: issue.component,
    line: issue.line,
    message: issue.message,
    type: issue.type,
  }));
}

export function filePathOf(issue: SonarIssue): string {
  const parts = issue.component.split(':');
  return parts.length > 1 ? parts.slice(1).join(':') : parts[0];
}
