import azure.functions as func
import json
import logging
import os

from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient, ContentSettings

app = func.FunctionApp()

STORAGE_ACCOUNT = "sttibyan"
CONTAINER_NAME = "tibyan-data"


@app.route(
    route="format_json",
    methods=["POST"],
    auth_level=func.AuthLevel.FUNCTION
)
def format_json(req: func.HttpRequest) -> func.HttpResponse:

    try:
        body = req.get_json()
        source_path = body.get("source_path")

        if not source_path:
            return func.HttpResponse(
                "source_path is required",
                status_code=400
            )

        if not source_path.startswith("staging/requests/"):
            return func.HttpResponse(
                "Invalid source path",
                status_code=400
            )

        # Authenticate with Azure
        credential = DefaultAzureCredential(
            managed_identity_client_id=os.getenv("AZURE_CLIENT_ID")
        )

        blob_service = BlobServiceClient(
            account_url=f"https://{STORAGE_ACCOUNT}.blob.core.windows.net",
            credential=credential
        )

        container = blob_service.get_container_client(
            CONTAINER_NAME
        )

        # Read transformed JSON
        source_blob = container.get_blob_client(source_path)

        content = source_blob.download_blob().readall()

        data = json.loads(content)

        # Format JSON with indentation
        formatted_json = json.dumps(
            data,
            indent=2,
            ensure_ascii=False
        )

        # Generate final output path
        file_name = source_path.split("/")[-1]
        file_name = file_name.rsplit(".", 1)[0] + ".json"

        output_path = f"processed/requests/{file_name}"

        # Save formatted JSON
        output_blob = container.get_blob_client(output_path)

        output_blob.upload_blob(
            formatted_json.encode("utf-8"),
            overwrite=True,
            content_settings=ContentSettings(
                content_type="application/json"
            )
        )

        logging.info("JSON formatting completed successfully.")

        return func.HttpResponse(
            json.dumps({
                "status": "Succeeded",
                "source_path": source_path,
                "output_path": output_path
            }),
            status_code=200,
            mimetype="application/json"
        )

    except Exception:
        logging.exception("JSON formatting failed.")

        return func.HttpResponse(
            json.dumps({
                "status": "Failed",
                "message": "JSON formatting failed."
            }),
            status_code=500,
            mimetype="application/json"
        )