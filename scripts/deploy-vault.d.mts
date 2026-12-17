export interface DeployOptions {
	projectRoot?: string;
	configPath?: string;
	vaults?: string[];
	backup?: boolean;
	dryRun?: boolean;
	skipBuild?: boolean;
	environment?: Record<string, string | undefined>;
	deploymentId?: string;
	hooks?: {
		beforeCommit?: (input: {
			vault: { name: string; pluginRoot: string };
			file: { name: string; source: string; target: string };
			index: number;
			deploymentId: string;
		}) => void;
	};
}

export interface ParsedDeployArguments {
	configPath: string | null;
	vaults: string[];
	dryRun: boolean;
	skipBuild: boolean;
	help?: boolean;
}

export interface DeployVaultResult {
	name: string;
	path: string;
	pluginPath: string;
	changed: string[];
	unchanged: string[];
	backupPath: string | null;
}

export interface DeployResult {
	dryRun: boolean;
	changed: boolean;
	vaults: DeployVaultResult[];
}

export const PROJECT_ROOT: string;

export function deployRelease(options?: DeployOptions): DeployResult;

export function parseArguments(argumentsList: string[]): ParsedDeployArguments;
