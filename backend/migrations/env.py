from alembic import context

from app.db import make_engine
from app.models import Base
from app.settings import get_settings

# Tests and the command line pass their own address. Otherwise the settings decide.
url = context.config.attributes.get("database_url") or get_settings().database_url
engine = make_engine(url)
with engine.connect() as connection:
    context.configure(
        connection=connection, target_metadata=Base.metadata, compare_server_default=True
    )
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
