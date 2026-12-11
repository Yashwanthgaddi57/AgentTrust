"""AgentTrust core library.

Shared by the control plane, the enforcement gateway and the worker.

The most security-sensitive code in this package is ``policy_engine`` (the
deterministic authorization evaluator) and ``executor`` (the only place where
downstream side effects happen). Both are designed to fail closed.
"""

from agenttrust.core.config import Settings, get_settings

__all__ = ["Settings", "get_settings"]
