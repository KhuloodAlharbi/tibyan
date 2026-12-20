"""Own shared resources for the chatbot and compliance workflows.

Parts 3–7 of 01_core_retrieval.ipynb reuse a corpus, reranker and clients.
Open one resource scope per worker. PostgreSQL reads borrow connections
from the same pool during BM25 construction and subsequent requests.
"""

from __future__ import annotations

from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from ..llm.client import get_llm_client
from ..rag.retrieval.keyword import KeywordIndex, get_keyword_index
from ..rag.retrieval.reranker import load_reranker
from .config import REQUIREMENTS_CACHE_DIR
from .database import open_database_pool

if TYPE_CHECKING:
    import requests
    from azure.core.credentials import TokenCredential
    from langchain_openai import ChatOpenAI
    from sentence_transformers import CrossEncoder


@dataclass
class AppDependencies:
    """Shared search resources and optional document clients for one worker.

    The index and model serve both workflows. An omitted LLM client uses
    the lazy shared client in ask(). The cache directory survives shutdown.
    """

    session: requests.Session
    index: KeywordIndex
    model: CrossEncoder
    credential: TokenCredential | None = None
    llm: ChatOpenAI | None = None
    cache_dir: Path = REQUIREMENTS_CACHE_DIR
    keyword_pool: ThreadPoolExecutor | None = None


@contextmanager
def open_dependencies(*, cache_dir: Path = REQUIREMENTS_CACHE_DIR) -> Iterator[AppDependencies]:
    """Acquire shared resources explicitly and release them at worker shutdown.

    Args:
        cache_dir: Directory for persistent regulatory requirement files.

    Yields:
        Resources shared by every workflow invocation within this scope.

    Raises:
        ImportError: If runtime dependencies are missing.
        TibyanError: If the corpus cannot be loaded.
        OSError: If model files are unavailable.
        RuntimeError: If model initialization fails.
    """
    import requests
    from azure.identity import DefaultAzureCredential

    with ExitStack() as stack:
        stack.enter_context(open_database_pool())
        session = stack.enter_context(requests.Session())
        credential = DefaultAzureCredential()
        stack.callback(credential.close)
        stack.callback(get_llm_client.cache_clear)
        stack.callback(get_keyword_index.cache_clear)
        stack.callback(load_reranker.cache_clear)
        # Bound concurrent BM25 work across requests and join it before cleanup.
        keyword_pool = stack.enter_context(
            ThreadPoolExecutor(max_workers=4, thread_name_prefix="bm25")
        )
        yield AppDependencies(
            session=session,
            index=get_keyword_index(),
            model=load_reranker(),
            credential=credential,
            cache_dir=cache_dir,
            keyword_pool=keyword_pool,
        )
