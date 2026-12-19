import { describe, it } from 'node:test';
import assert from 'node:assert';
import { fetchOpenIssues, filePathOf, SonarIssue } from '../src/sonar.js';

describe('sonar client', () => {
  it('should fetch open issues', async () => {
    const fakeFetch = async (url: string, options: any) => {
      assert.strictEqual(options.headers['Authorization'], 'Basic dG9rZW46');
      return {
        ok: true,
        json: async () => ({
          issues: [
            { key: '1', rule: 'rule1', severity: 'BLOCKER', component: 'proj:file1.ts', message: 'msg1', type: 'BUG' },
            { key: '2', rule: 'rule2', severity: 'MAJOR', component: 'proj:file2.ts', line: 10, message: 'msg2', type: 'VULN' }
          ]
        })
      };
    };

    const issues = await fetchOpenIssues({
      projectKey: 'proj',
      token: 'token',
      fetchFn: fakeFetch as any
    });

    assert.strictEqual(issues.length, 2);
    assert.strictEqual(issues[0].key, '1');
    assert.strictEqual(issues[1].line, 10);
  });

  it('should not send Authorization header when token is absent', async () => {
    const fakeFetch = async (url: string, options: any) => {
      assert.strictEqual(options.headers['Authorization'], undefined);
      return {
        ok: true,
        json: async () => ({ issues: [] })
      };
    };

    await fetchOpenIssues({
      projectKey: 'proj',
      fetchFn: fakeFetch as any
    });
  });

  it('should throw on HTTP 500', async () => {
    const fakeFetch = async () => ({ ok: false, status: 500 });
    await assert.rejects(
      fetchOpenIssues({ projectKey: 'proj', fetchFn: fakeFetch as any }),
      { message: 'HTTP 500' }
    );
  });

  it('filePathOf should strip project prefix', () => {
    const issue: SonarIssue = { key: '1', rule: 'r', severity: 's', component: 'proj:file.ts', message: 'm', type: 't' };
    assert.strictEqual(filePathOf(issue), 'file.ts');
  });

  it('filePathOf should return component if no colon', () => {
    const issue: SonarIssue = { key: '1', rule: 'r', severity: 's', component: 'file.ts', message: 'm', type: 't' };
    assert.strictEqual(filePathOf(issue), 'file.ts');
  });
});
