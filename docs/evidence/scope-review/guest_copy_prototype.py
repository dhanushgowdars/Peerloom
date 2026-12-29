"""Prototype: 200 private copies of the sample, copied inside PostgreSQL."""
import sys, time, uuid
sys.path.insert(0, ".")
import sqlalchemy as sa
from alembic import command
from app.cli import alembic_config
from seeds.sample import load_sample
from sqlalchemy.orm import Session
U="postgresql+psycopg://peerloom:peerloom@localhost:5432/guestcopy_test"
command.upgrade(alembic_config(U),"head"); e=sa.create_engine(U)
with Session(e) as s: t=time.time(); load_sample(s); s.commit(); print("today's loader ms",round((time.time()-t)*1e3))
m=sa.MetaData(); m.reflect(e)
SRC=None
def cols(t): return [c.name for c in m.tables[t].columns if c.computed is None and c.identity is None]
MAP={"spaces":{"id"},"users":{"id"},"memberships":{"id","user_id","space_id"},"member_skills":{"id","membership_id"},"goals":{"id","membership_id"},"availability":{"id","membership_id"}}
def sql(t):
    ex=[]
    for c in cols(t):
        if c in MAP[t]: ex.append(f"md5(:g||a.{c}::text)::uuid")
        elif t=="users" and c=="email": ex.append(":g||'.'||a.email")
        else: ex.append("a."+c)
    j={"spaces":"where a.id=:s","users":"where exists(select 1 from memberships x where x.user_id=a.id and x.space_id=:s)","memberships":"where a.space_id=:s"}.get(t,"join memberships x on x.id=a.membership_id where x.space_id=:s")
    return sa.text(f"insert into {t}({','.join(cols(t))}) select {','.join(ex)} from {t} a {j}")
Q=[sql(t) for t in MAP]
with e.connect() as c: SRC=c.scalar(sa.text("select id from spaces where is_sample")); size0=c.scalar(sa.text("select pg_database_size(current_database())"))
ms=[];rows=0;ids=[]
for i in range(200):
    g=uuid.uuid4().hex; t=time.time()
    with e.begin() as c: n=sum(c.execute(q,{"g":g,"s":SRC}).rowcount for q in Q)
    ms.append((time.time()-t)*1e3); rows=n; ids.append(g)
ms.sort()
with e.connect() as c: size1=c.scalar(sa.text("select pg_database_size(current_database())"))
print("rows each",rows,"copy ms median",round(ms[100],1),"p95",round(ms[190],1),"max",round(ms[-1],1),"MB for 200",round((size1-size0)/1e6,1))
d=[]
for g in ids[:50]:
    t=time.time()
    with e.begin() as c:
        sp=c.scalar(sa.text("select md5(:g||:s)::uuid"),{"g":g,"s":str(SRC)})
        us=c.scalars(sa.text("select user_id from memberships where space_id=:p"),{"p":sp}).all()
        c.execute(sa.text("delete from spaces where id=:p"),{"p":sp}); c.execute(sa.text("delete from users where id=any(:u)"),{"u":us})
    d.append((time.time()-t)*1e3)
d.sort(); print("delete ms median",round(d[25],1),"p95",round(d[47],1))
with e.connect() as c: print("left",{t:c.scalar(sa.text(f"select count(*) from {t}")) for t in MAP}, "source untouched", c.scalar(sa.text("select count(*) from memberships where space_id=:s"),{"s":SRC}))
