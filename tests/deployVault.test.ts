import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { deployRelease, parseArguments } from '../scripts/deploy-vault.mjs';

const temporaryRoots: string[] = [];

afterEach(() => {
	for (const root of temporaryRoots.splice(0)) {
		rmSync(root, { force: true, recursive: true });
	}
});

function createFixture() {
	const root = mkdtempSync(join(tmpdir(), 'ai-organiser-deploy-'));
	const projectRoot = join(root, 'project');
	const vaultRoot = join(root, 'Test Vault');
	const pluginRoot = join(vaultRoot, '.obsidian', 'plugins', 'ai-organiser');

	temporaryRoots.push(root);
	mkdirSync(projectRoot, { recursive: true });
	mkdirSync(join(vaultRoot, '.obsidian'), { recursive: true });

	writeFileSync(join(projectRoot, 'manifest.json'), JSON.stringify({ id: 'ai-organiser' }));
	writeFileSync(join(projectRoot, 'main.js'), 'new main');
	writeFileSync(join(projectRoot, 'styles.css'), 'new styles');

	return { projectRoot, vaultRoot, pluginRoot };
}

function seedInstalledPlugin(pluginRoot: string) {
	mkdirSync(pluginRoot, { recursive: true });
	writeFileSync(join(pluginRoot, 'main.js'), 'old main');
	writeFileSync(join(pluginRoot, 'manifest.json'), '{"id":"ai-organiser","version":"old"}');
	writeFileSync(join(pluginRoot, 'styles.css'), 'old styles');
}

describe('vault deployment', () => {
	it('parses the deployment CLI options', () => {
		expect(parseArguments([
			'--config',
			'ai-organiser-deploy.local.json',
			'--vault',
			'C:/Vaults/Test',
			'--dry-run',
			'--skip-build',
		])).toEqual({
			configPath: 'ai-organiser-deploy.local.json',
			vaults: ['C:/Vaults/Test'],
			dryRun: true,
			skipBuild: true,
		});
	});

	it('dry-runs without requiring plugin-specific binary assets', () => {
		const { projectRoot, vaultRoot, pluginRoot } = createFixture();

		const result = deployRelease({
			projectRoot,
			vaults: [vaultRoot],
			dryRun: true,
			skipBuild: true,
		});

		expect(result.changed).toBe(true);
		expect(result.vaults[0]).toMatchObject({
			name: 'Test Vault',
			pluginPath: pluginRoot,
			changed: ['main.js', 'manifest.json', 'styles.css'],
			unchanged: [],
		});
		expect(existsSync(pluginRoot)).toBe(false);
	});

	it('loads the schema-backed multi-vault configuration', () => {
		const { projectRoot, vaultRoot, pluginRoot } = createFixture();
		const configPath = join(projectRoot, 'ai-organiser-deploy.local.json');
		writeFileSync(configPath, JSON.stringify({
			$schema: './ai-organiser-deploy.schema.json',
			backup: true,
			vaults: [{
				name: 'Configured Vault',
				path: vaultRoot,
				enabled: true,
			}],
		}));

		const result = deployRelease({
			projectRoot,
			configPath,
			dryRun: true,
			skipBuild: true,
		});

		expect(result.vaults[0]).toMatchObject({
			name: 'Configured Vault',
			pluginPath: pluginRoot,
		});
	});

	it('backs up changed files and installs the release atomically', () => {
		const { projectRoot, vaultRoot, pluginRoot } = createFixture();
		seedInstalledPlugin(pluginRoot);

		const result = deployRelease({
			projectRoot,
			vaults: [vaultRoot],
			skipBuild: true,
			deploymentId: 'test-deploy',
		});

		const backupPath = result.vaults[0].backupPath;
		expect(result.changed).toBe(true);
		expect(backupPath).toBe(join(pluginRoot, '.ai-organiser-backups', 'test-deploy'));
		expect(readFileSync(join(pluginRoot, 'main.js'), 'utf8')).toBe('new main');
		expect(readFileSync(join(backupPath ?? '', 'main.js'), 'utf8')).toBe('old main');
		expect(readFileSync(join(pluginRoot, 'manifest.json'), 'utf8')).toBe('{"id":"ai-organiser"}');
		expect(existsSync(join(pluginRoot, '.ai-organiser-rollback-test-deploy'))).toBe(false);
	});

	it('restores every completed write when a later commit fails', () => {
		const { projectRoot, vaultRoot, pluginRoot } = createFixture();
		seedInstalledPlugin(pluginRoot);

		expect(() => deployRelease({
			projectRoot,
			vaults: [vaultRoot],
			skipBuild: true,
			deploymentId: 'rollback-deploy',
			hooks: {
				beforeCommit: ({ index }) => {
					if (index === 1) throw new Error('simulated failure');
				},
			},
		})).toThrow('simulated failure');

		expect(readFileSync(join(pluginRoot, 'main.js'), 'utf8')).toBe('old main');
		expect(readFileSync(join(pluginRoot, 'manifest.json'), 'utf8')).toBe(
			'{"id":"ai-organiser","version":"old"}',
		);
		expect(readFileSync(join(pluginRoot, 'styles.css'), 'utf8')).toBe('old styles');
		expect(existsSync(join(pluginRoot, '.ai-organiser-rollback-rollback-deploy'))).toBe(false);
	});
});
