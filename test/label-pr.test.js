import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const workflow = await readFile(new URL('../.github/workflows/label-pr.yaml', import.meta.url), 'utf8');
const script = workflow.split('          script: |\n')[1]
  .split('\n')
  .map((line) => line.replace(/^ {12}/, ''))
  .join('\n');
const runScript = new (Object.getPrototypeOf(async function () {}).constructor)('github', 'context', script);

async function labelPullRequest({ title, author = 'contributor', pages = [[]], existing = [] }) {
  const calls = [];
  const cursors = [];
  const github = {
    graphql: async (_query, { cursor }) => {
      cursors.push(cursor);
      const index = cursors.length - 1;
      return {
        repository: {
          pullRequest: {
            commits: {
              nodes: pages[index].map((message) => ({ commit: { message } })),
              pageInfo: { hasNextPage: index < pages.length - 1, endCursor: `page-${index}` },
            },
          },
        },
      };
    },
    rest: { issues: { addLabels: async (params) => calls.push(params) } },
  };
  const context = {
    repo: { owner: 'owner', repo: 'repo' },
    payload: {
      pull_request: {
        number: 42, title, user: { login: author }, labels: existing.map((name) => ({ name })),
      },
    },
  };

  await runScript(github, context);
  return { calls, cursors };
}

test('labels title and commit messages across all pages', async () => {
  const { calls, cursors } = await labelPullRequest({
    title: 'NEW feature',
    pages: [['Update settings'], ['Fix a bug', 'docs: explain configuration']],
  });
  assert.deepEqual(cursors, [null, 'page-0']);
  assert.deepEqual(calls[0], {
    owner: 'owner', repo: 'repo', issue_number: 42,
    labels: ['enhancement', 'bug', 'documentation'],
  });
});

test('labels Dependabot PRs without duplicating existing labels', async () => {
  const { calls } = await labelPullRequest({
    title: 'Bump package', author: 'dependabot[bot]', existing: ['dependencies'],
  });
  assert.deepEqual(calls, []);
  const result = await labelPullRequest({ title: 'Bump package', author: 'dependabot[bot]' });
  assert.deepEqual(result.calls[0].labels, ['dependencies']);
});

test('does not label unrelated words', async () => {
  const { calls } = await labelPullRequest({ title: 'Prefix and documentation' });
  assert.deepEqual(calls, []);
});
