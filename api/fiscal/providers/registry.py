"""Factory/Registry de provedores fiscais.

Para plugar um novo provedor real (ex.: Nuvem Fiscal ou Focus NFe), basta implementar
BaseFiscalProvider em um módulo separado e registrá-lo em PROVIDERS abaixo.
"""

from fiscal.models import FiscalProviderType
from .base import BaseFiscalProvider, FiscalProviderError
from .mock import MockFiscalProvider

PROVIDERS: dict[str, type[BaseFiscalProvider]] = {
    FiscalProviderType.MOCK: MockFiscalProvider,
}


def get_fiscal_provider(provider_code: str) -> BaseFiscalProvider:
    provider_cls = PROVIDERS.get(provider_code)
    if provider_cls is None:
        raise FiscalProviderError(
            f"Provedor fiscal '{provider_code}' ainda não está ativado neste ambiente. "
            "Utilize o provedor 'MOCK' ou configure o adaptador correspondente."
        )
    return provider_cls()
