# Migration Plan: File System Management to Azure Storage
## Understanding
## Assumptions
- App uses local file paths for uploads/downloads
- Need Azure SDK (Blob/File Client) and storage account config
- Migration tasks already exist in assessment
## Approach
1. Identify all file IO usages in codebase
2. For each, decide target: Blob or File storage
3. Update references to use Azure SDK clients
4. Configure storage account in appsettings
5. Verify build and no file IO calls remain

We'll start by listing all file-related usages and then pick specific migration tasks to implement.