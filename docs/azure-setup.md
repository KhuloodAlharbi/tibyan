# Azure Storage setup

Each developer connects the app to their **own** storage account. Do this once.

The app signs in to Azure with your `az login` (Managed Identity when deployed). It never uses account keys or connection strings.

## 1. Sign in and set names

```bash
az login
SA=your-storage-account     # e.g. sttibyan02
RG=your-resource-group
```

## 2. Storage account (skip if you have one)

It must be **ADLS Gen2** (`--hns true`).

```bash
az storage account create -n $SA -g $RG -l uaenorth \
  --sku Standard_LRS --kind StorageV2 --hns true
```

## 3. Container

```bash
az storage container-rm create --storage-account $SA -n tibyan-data
```

## 4. Permissions for yourself

```bash
ME=$(az ad signed-in-user show --query id -o tsv)
ID=$(az storage account show -n $SA -g $RG --query id -o tsv)
az role assignment create --assignee $ME --role "Storage Blob Data Contributor" \
  --scope $ID/blobServices/default/containers/tibyan-data
az role assignment create --assignee $ME --role "Storage Blob Delegator" --scope $ID
```

- **Data Contributor:** read, write and delete files in the container.
- **Delegator:** sign the short-lived upload links the browser uses.

Roles take 5 to 10 minutes to start working.

## 5. CORS (so the browser can upload)

In the Azure portal: storage account → **Resource sharing (CORS)** → **Blob service**:

| Allowed origins         | Allowed methods         | Allowed headers | Exposed headers | Max age |
| ----------------------- | ----------------------- | --------------- | --------------- | ------- |
| `http://localhost:3000` | GET, PUT, HEAD, OPTIONS | `*`             | `*`             | 3600    |

Add the real site's address here when it's deployed.

## 6. `.env.local`

```
AZURE_STORAGE_ACCOUNT=your-storage-account
AZURE_STORAGE_CONTAINER=tibyan-data
```

## Check it works

Run `npm run dev`, sign in as `sara.alnouri@example.com` / `Employee#2026`, and submit a request. Then:

```bash
az storage blob list --account-name $SA --container-name tibyan-data --auth-mode login \
  --prefix raw/requests/submitted_documents/EMP-TEST-001/ --output table
```

You should see the documents, then `request.json` (written last) in a folder like `REQ-011/`.

## If it fails

"The document storage can't be reached":

- The roles aren't active yet: wait a few minutes.
- `az login` is on another account or subscription: check `az account show`.
- A wrong name in `.env.local`: restart `npm run dev` after fixing it.

An upload fails in the browser: check the CORS rule in step 5.
