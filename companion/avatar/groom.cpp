// Writes the strands from groom.py as an Alembic groom for Unreal Engine: one curves object per group, in Unreal's centimetres and axes.
//   g++ -O2 -std=c++17 groom.cpp -lAlembic -lImath -o write_groom && ./write_groom in.strands out.abc
#include <Alembic/AbcGeom/All.h>
#include <Alembic/AbcCoreOgawa/All.h>
#include <cstdio>
#include <string>
#include <vector>
using namespace Alembic::AbcGeom;

static void version(OCompoundProperty at) {
  OInt16Property(at, "groom_version_major").set(1); OInt16Property(at, "groom_version_minor").set(5);
  OStringProperty(at, "groom_tool").set("Mira companion groom.py");
}

int main(int argc, char** argv) {
  if (argc < 3) { std::puts("usage: write_groom in.strands out.abc [group names]"); return 2; }
  FILE* f = std::fopen(argv[1], "rb"); int32_t head[2]; if (!f || std::fread(head, 4, 2, f) != 2) { std::puts("cannot read the strands"); return 1; }
  const size_t n = head[0], k = head[1]; std::vector<int32_t> group(n); std::vector<V2f> uv(n); std::vector<V3f> P(n * k); std::vector<float> W(n * k);
  if (std::fread(group.data(), 4, n, f) != n || std::fread(uv.data(), 8, n, f) != n || std::fread(P.data(), 12, n * k, f) != n * k || std::fread(W.data(), 4, n * k, f) != n * k) { std::puts("the file is cut short"); return 1; }
  std::fclose(f);
  std::vector<std::string> names(argv + 3, argv + argc); if (names.empty()) names = {"scalp", "tail", "fringe", "face", "flyaways"};
  for (int32_t g : group) if (g < 0 || size_t(g) >= names.size()) { std::puts("a group has no name"); return 1; }
  OArchive archive(Alembic::AbcCoreOgawa::WriteArchive(), argv[2]); OXform top(archive.getTop(), "groom"); { XformSample x; top.getSchema().set(x); } version(top.getSchema().getArbGeomParams());
  int32_t id = 0;
  for (size_t a = 0; a < n;) {
    size_t b = a; while (b < n && group[b] == group[a]) b++;
    const size_t m = b - a; const int32_t g = group[a]; std::vector<int32_t> counts(m, int32_t(k)), groups(m, g), ids(m); for (auto& i : ids) i = id++;
    OCurves curves(top, names[g]); auto& s = curves.getSchema();
    OFloatGeomParam::Sample width(FloatArraySample(&W[a * k], m * k), kVertexScope);
    s.set(OCurvesSchema::Sample(V3fArraySample(&P[a * k], m * k), Int32ArraySample(counts.data(), m), kLinear, kNonPeriodic, width, OV2fGeomParam::Sample(), ON3fGeomParam::Sample(), kNoBasis));
    auto arb = s.getArbGeomParams(); version(arb);
    OInt32GeomParam(arb, "groom_group_id", false, kUniformScope, 1).set({Int32ArraySample(groups.data(), m), kUniformScope});
    OInt32GeomParam(arb, "groom_id", false, kUniformScope, 1).set({Int32ArraySample(ids.data(), m), kUniformScope});
    OV2fGeomParam(arb, "groom_root_uv", false, kUniformScope, 1).set({V2fArraySample(&uv[a], m), kUniformScope});
    OFloatGeomParam(arb, "groom_width", false, kVertexScope, 1).set({FloatArraySample(&W[a * k], m * k), kVertexScope});
    a = b;
  }
  return 0;
}
