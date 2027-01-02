#import "BayEngine.h"

#include <TargetConditionals.h>

// Filament has no library for Intel Macs: there the engine is never made.
#if TARGET_OS_OSX && !defined(__arm64__)

@implementation BayShape
- (instancetype)initWithVertices:(NSData *)v indices:(NSData *)i paints:(NSData *)p lamps:(NSData *)l spots:(NSData *)s facts:(NSData *)f land:(BOOL)land { return [super init]; }
@end

@implementation BayEngine
+ (instancetype)engineWithWaves:(NSData *)waves side:(int)side { return nil; }
- (int)add:(BayShape *)shape ring:(BOOL)ring { return 0; }
- (void)remove:(int)land {}
- (void)show:(int)land visible:(BOOL)visible {}
- (void)place:(const BayCopy *)copies count:(int)count {}
- (BOOL)draw:(BayFrame)frame anyway:(BOOL)anyway { return NO; }
- (void)finish {}
- (NSData *)picture:(BayFrame)frame width:(int)width height:(int)height { return nil; }
@end

#else

#include <filament/Camera.h>
#include <filament/ColorGrading.h>
#include <filament/Engine.h>
#include <filament/IndexBuffer.h>
#include <filament/IndirectLight.h>
#include <filament/LightManager.h>
#include <filament/Material.h>
#include <filament/MaterialInstance.h>
#include <filament/RenderableManager.h>
#include <filament/Renderer.h>
#include <filament/Scene.h>
#include <filament/SwapChain.h>
#include <filament/Texture.h>
#include <filament/TextureSampler.h>
#include <filament/ToneMapper.h>
#include <filament/TransformManager.h>
#include <filament/VertexBuffer.h>
#include <filament/View.h>
#include <filament/Viewport.h>
#include <math/half.h>
#include <math/mat3.h>
#include <math/mat4.h>
#include <math/norm.h>
#include <utils/EntityManager.h>

#include <algorithm>
#include <cmath>
#include <map>
#include <vector>

using namespace filament;
using namespace filament::math;
using utils::Entity;

namespace {
/// Filament's shadow bias and precision suit scenes metres wide, so the table is drawn a thousand times its size.
constexpr float SCALE = 1000;
/// The land is cut into tiles, so what is off screen isn't drawn: how many across and down, and the ground they cover.
constexpr int ACROSS = 10, DOWN = 16;
constexpr float WEST = -0.56f, WIDE = 1.12f, NORTH = -0.8f, LONG = 1.7f;
/// What is drawn after what: the ring covers all of the land, and the boats and every lamp cover the ring.
constexpr uint8_t GROUND = 2, RING = 3, BOATS = 4;
/// The kind of paint that is water.
constexpr int WATER = 6;
/// The sky that surfaces mirror: a cube's side in texels, and its levels, each blurred more.
constexpr int SKY = 32, SKY_LEVELS = 6;
constexpr float PI = float(M_PI);

float3 f3(simd_float3 v) { return { v.x, v.y, v.z }; }

struct Part { size_t offset, count; Box box; bool water; };
struct Glow { std::vector<float3> at; std::vector<ubyte4> tint; std::vector<float2> corner, size; std::vector<uint32_t> order; };

/// Hands a list to the engine, which frees it once the GPU has it.
template <class T> backend::BufferDescriptor keep(std::vector<T> v) {
    auto* p = new std::vector<T>(std::move(v));
    return { p->data(), p->size() * sizeof(T), [](void*, size_t, void* u) { delete static_cast<std::vector<T>*>(u); }, p };
}

short4 frame(float3 n) {
    // T, B and N as the columns: for the water T is east and B is north.
    const float3 t = std::abs(n.y) > 0.999f ? float3 { 1, 0, 0 } : normalize(cross(float3 { 0, 1, 0 }, n));
    return packSnorm16(mat3f::packTangentFrame({ t, cross(n, t), n }).xyzw);
}
}

@implementation BayShape {
@package
    std::vector<float3> _at;
    std::vector<short4> _turn;
    std::vector<ubyte4> _color;
    std::vector<short4> _spots;
    std::vector<ubyte4> _facts;
    std::vector<uint32_t> _order;
    std::vector<Part> _parts;
    Glow _glow;
    BOOL _land;
}

- (instancetype)initWithVertices:(NSData *)vertices indices:(NSData *)indices paints:(NSData *)paints lamps:(NSData *)lamps
                           spots:(NSData *)spots facts:(NSData *)facts land:(BOOL)land {
    self = [super init];
    _land = land;
    const auto* v = static_cast<const float*>(vertices.bytes);
    const auto* source = static_cast<const uint32_t*>(indices.bytes);
    const auto* paint = static_cast<const float4*>(paints.bytes);
    const size_t count = vertices.length / 36, total = indices.length / 4, shades = paints.length / 16;
    std::vector<uint8_t> kinds(count);
    if (spots.length == count * sizeof(short4) && facts.length == count * sizeof(ubyte4)) {
        const auto* s = static_cast<const short4*>(spots.bytes);
        const auto* f = static_cast<const ubyte4*>(facts.bytes);
        _spots.assign(s, s + count);
        _facts.assign(f, f + count);
    }
    _at.resize(count);
    _turn.resize(count);
    _color.resize(count);
    for (size_t i = 0; i < count; i++, v += 9) {
        const float3 c { v[6], v[7], v[8] };
        for (size_t p = 0; p < shades; p++)
            if (distance(paint[p].xyz, c) < 0.004f) kinds[i] = uint8_t(paint[p].w);
        _at[i] = float3 { v[0], v[1], v[2] } * (land ? SCALE : 1);
        _turn[i] = frame(normalize(float3 { v[3], v[4], v[5] }));
        // A square root keeps the dark paints' steps in eight bits. The last byte has the kind, then five bits that
        // tell a building from the next by its shade, before the shade is rounded away.
        const float house = dot(c, float3 { 37.7f, 91.3f, 531.0f });
        _color[i] = ubyte4(float4 { sqrt(c) * 255.0f + 0.5f, kinds[i] * 32 + int((house - std::floor(house)) * 32) });
    }
    // Two lists for each tile: its ground and its water.
    std::map<int, std::vector<uint32_t>> tiles;
    for (size_t t = 0; t + 2 < total; t += 3) {
        int key = 0;
        if (land) {
            const float3 m = (_at[source[t]] + _at[source[t + 1]] + _at[source[t + 2]]) / (3 * SCALE);
            const int x = std::clamp(int((m.x - WEST) / WIDE * ACROSS), 0, ACROSS - 1);
            const int z = std::clamp(int((m.z - NORTH) / LONG * DOWN), 0, DOWN - 1);
            key = 2 * (z * ACROSS + x) + (kinds[source[t]] == WATER ? 1 : 0);
        }
        auto& into = tiles[key];
        into.insert(into.end(), source + t, source + t + 3);
    }
    _order.reserve(total);
    for (const auto& [key, list] : tiles) {
        float3 low(1e9f), high(-1e9f);
        for (uint32_t i : list) { low = min(low, _at[i]); high = max(high, _at[i]); }
        _parts.push_back({ _order.size(), list.size(), Box().set(low, high + 1e-6f), (key & 1) != 0 });
        _order.insert(_order.end(), list.begin(), list.end());
    }
    [self glow:lamps];
    return self;
}

/// A square for each lamp: not every GPU has points with a size.
- (void)glow:(NSData *)lamps {
    const auto* l = static_cast<const float*>(lamps.bytes);
    for (uint32_t i = 0; i < lamps.length / 32; i++, l += 8) {
        for (uint32_t k = 0; k < 4; k++) {
            _glow.at.push_back({ l[0], l[1], l[2] });
            _glow.tint.push_back(ubyte4(float4 { l[3], l[4], l[5], 1 } * 255.0f));
            _glow.size.push_back({ l[7], l[6] });
            _glow.corner.push_back({ float(k & 1), float(k >> 1) });
        }
        for (uint32_t k : { 0, 1, 2, 2, 1, 3 }) _glow.order.push_back(i * 4 + k);
    }
}
@end

namespace {
struct Model {
    VertexBuffer* vertices;
    IndexBuffer* indices;
    std::vector<Part> parts;
    VertexBuffer* lamps = nullptr;
    IndexBuffer* lampOrder = nullptr;
    size_t lampCount = 0;
    bool land, ring;
    /// What its walls are is known.
    bool fronts = false;
};
/// A model on the map: a layer of the land, or a boat.
struct Copy {
    std::vector<Entity> entities, lights;
    std::vector<MaterialInstance*> lamps;
    bool shown = true;
};
}

@implementation BayEngine {
    Engine* _engine;
    SwapChain* _chain;
    Renderer* _renderer;
    Scene* _scene;
    View* _view;
    Camera* _camera;
    Entity _sun;
    Material *_paint, *_fronts, *_sea, *_far, *_lamp;
    MaterialInstance *_land, *_town, *_boat, *_ring, *_water, *_behind;
    Texture* _mirror;
    IndirectLight* _ambient;
    BayFrame _lit;
    std::vector<Model> _models;
    /// The land's layers by model, and as many copies of each boat as were ever needed at once.
    std::map<int, Copy> _layers;
    std::map<int, std::vector<Copy>> _boats;
    CGSize _size;
    /// Everything drawn, and every instance of a material, to free at the end.
    std::vector<Entity> _drawn;
    std::vector<MaterialInstance*> _looks;
}

+ (instancetype)engineWithWaves:(NSData *)waves side:(int)side {
    NSMutableDictionary<NSString *, NSData *>* read = [NSMutableDictionary dictionary];
    for (NSString *name in @[ @"land", @"town", @"water", @"backdrop", @"lamp" ]) {
        NSURL *url = [SWIFTPM_MODULE_BUNDLE URLForResource:name withExtension:@"filamat" subdirectory:@"Materials"];
        NSData *data = url ? [NSData dataWithContentsOfURL:url] : nil;
        if (!data) return nil;
        read[name] = data;
    }
    // By default the engine stops the app when it gets no drawable. This drops the frame.
    Engine::Config config;
    config.metalDisablePanicOnDrawableFailure = true;
    Engine* engine = Engine::Builder().backend(Engine::Backend::METAL).config(&config).build();
    return engine ? [[self alloc] initWithEngine:engine materials:read waves:waves side:side] : nil;
}

- (instancetype)initWithEngine:(Engine*)engine materials:(NSDictionary<NSString *, NSData *> *)materials waves:(NSData *)waves side:(int)side {
    self = [super init];
    _engine = engine;
    _renderer = engine->createRenderer();
    _scene = engine->createScene();
    _view = engine->createView();
    _camera = engine->createCamera(utils::EntityManager::get().create());
    _camera->setExposure(1.0f);
    _view->setScene(_scene);
    _view->setCamera(_camera);
    const auto material = [&](NSString *name) { return Material::Builder().package(materials[name].bytes, materials[name].length).build(*engine); };
    _paint = material(@"land");
    _fronts = material(@"town");
    _sea = material(@"water");
    _far = material(@"backdrop");
    _lamp = material(@"lamp");
    // One with no shaders for this GPU: the 2D map takes over.
    if (!_paint || !_fronts || !_sea || !_far || !_lamp) return nil;
    _land = _paint->createInstance();
    _town = _fronts->createInstance();
    _boat = _paint->createInstance();
    _ring = _paint->createInstance();
    _water = _sea->createInstance();
    _behind = _far->createInstance();
    _looks = { _land, _town, _boat, _ring, _water, _behind };
    _boat->setParameter("own", 1.0f);
    _ring->setParameter("own", 2.0f);
    // Over the land whatever its height, and no boat is hidden behind it.
    _ring->setDepthCulling(false);
    _ring->setDepthWrite(false);
    NSURL *atlas = [SWIFTPM_MODULE_BUNDLE URLForResource:@"signs" withExtension:@"bin" subdirectory:@"Materials"];
    NSData *letters = atlas ? [NSData dataWithContentsOfURL:atlas] : nil;
    if (letters.length != 1024 * 512) letters = [NSMutableData dataWithLength:1024 * 512];
    [self ripples:waves side:side signs:letters];

    _sun = utils::EntityManager::get().create();
    LightManager::ShadowOptions shadow;
    shadow.mapSize = 2048;
    shadow.stable = false;
    shadow.constantBias = 0.004f;
    LightManager::Builder(LightManager::Type::DIRECTIONAL).castShadows(true).shadowOptions(shadow).build(*engine, _sun);
    _scene->addEntity(_sun);
    [self options];
    [self backdrop];
    return self;
}

- (void)dealloc {
    // Frees everything made with it, on the thread that made it. The engine stops the app if a material still has an
    // instance then, and an instance can go only once nothing is drawn with it.
    Engine* engine = _engine;
    if (!engine) return;
    const std::vector<Entity> drawn = std::move(_drawn);
    const std::vector<MaterialInstance*> looks = std::move(_looks);
    void (^end)(void) = ^{
        for (Entity e : drawn) engine->destroy(e);
        for (MaterialInstance* m : looks) engine->destroy(m);
        Engine* last = engine;
        Engine::destroy(&last);
    };
    if (NSThread.isMainThread) end();
    else dispatch_async(dispatch_get_main_queue(), end);
}

- (void)ripples:(NSData *)waves side:(int)side signs:(NSData *)letters {
    const auto* ink = static_cast<const uint8_t*>(letters.bytes);
    auto* pixels = new std::vector<uint8_t>(ink, ink + letters.length);
    Texture* signs = Texture::Builder().width(1024).height(512).levels(11).format(Texture::InternalFormat::R8)
        .usage(Texture::Usage::DEFAULT | Texture::Usage::GEN_MIPMAPPABLE).build(*_engine);
    signs->setImage(*_engine, 0, Texture::PixelBufferDescriptor(pixels->data(), pixels->size(), Texture::Format::R, Texture::Type::UBYTE,
        [](void*, size_t, void* u) { delete static_cast<std::vector<uint8_t>*>(u); }, pixels));
    signs->generateMipmaps(*_engine);
    TextureSampler clamp(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR, TextureSampler::MagFilter::LINEAR, TextureSampler::WrapMode::CLAMP_TO_EDGE);
    for (auto* m : { _land, _town, _boat, _ring }) m->setParameter("signs", signs, clamp);

    const auto* from = static_cast<const uint8_t*>(waves.bytes);
    auto* held = new std::vector<uint8_t>(from, from + waves.length);
    Texture* tile = Texture::Builder().width(side).height(side).levels(uint8_t(std::log2(side)) + 1).format(Texture::InternalFormat::RGBA8)
        .usage(Texture::Usage::DEFAULT | Texture::Usage::GEN_MIPMAPPABLE).build(*_engine);
    tile->setImage(*_engine, 0, Texture::PixelBufferDescriptor(held->data(), held->size(), Texture::Format::RGBA, Texture::Type::UBYTE,
        [](void*, size_t, void* u) { delete static_cast<std::vector<uint8_t>*>(u); }, held));
    tile->generateMipmaps(*_engine);
    TextureSampler repeat(TextureSampler::MinFilter::LINEAR_MIPMAP_LINEAR, TextureSampler::MagFilter::LINEAR, TextureSampler::WrapMode::REPEAT);
    repeat.setAnisotropy(4);
    _water->setParameter("waves", tile, repeat);
}

/// Soft shadows, the lamps' glow and smooth edges.
- (void)options {
#if TARGET_OS_SIMULATOR
    // It can't compare depths in a shadow map, so it takes the other kind.
    _view->setShadowType(View::ShadowType::VSM);
#else
    _view->setShadowType(View::ShadowType::PCF);
#endif
    _view->setMultiSampleAntiAliasingOptions({ .enabled = true, .sampleCount = 4 });
    _view->setAntiAliasing(View::AntiAliasing::NONE);
    _view->setBloomOptions({ .strength = 0.12f, .enabled = true });
    LinearToneMapper plain;
    _view->setColorGrading(ColorGrading::Builder().toneMapper(&plain).build(*_engine));
}

- (VertexBuffer *)corners {
    auto* v = VertexBuffer::Builder().vertexCount(3).bufferCount(1).attribute(VertexAttribute::POSITION, 0, VertexBuffer::AttributeType::FLOAT3).build(*_engine);
    v->setBufferAt(*_engine, 0, keep(std::vector<float3> { { -1, -1, 1 }, { 3, -1, 1 }, { -1, 3, 1 } }));
    return v;
}

/// The mist and the sky behind it all.
- (void)backdrop {
    auto* order = IndexBuffer::Builder().indexCount(3).bufferType(IndexBuffer::IndexType::USHORT).build(*_engine);
    order->setBuffer(*_engine, keep(std::vector<uint16_t> { 0, 1, 2 }));
    Entity e = utils::EntityManager::get().create();
    RenderableManager::Builder(1).geometry(0, RenderableManager::PrimitiveType::TRIANGLES, [self corners], order).material(0, _behind)
        .culling(false).priority(0).castShadows(false).receiveShadows(false).build(*_engine, e);
    _scene->addEntity(e);
    _drawn.push_back(e);
}

- (int)add:(BayShape *)shape ring:(BOOL)ring {
    Model model { .parts = shape->_parts, .land = bool(shape->_land), .ring = bool(ring) };
    model.fronts = !shape->_spots.empty();
    auto builder = VertexBuffer::Builder();
    builder.vertexCount(uint32_t(shape->_at.size())).bufferCount(model.fronts ? 5 : 3)
        .attribute(VertexAttribute::POSITION, 0, VertexBuffer::AttributeType::FLOAT3)
        .attribute(VertexAttribute::TANGENTS, 1, VertexBuffer::AttributeType::SHORT4).normalized(VertexAttribute::TANGENTS)
        .attribute(VertexAttribute::COLOR, 2, VertexBuffer::AttributeType::UBYTE4).normalized(VertexAttribute::COLOR);
    if (model.fronts)
        builder.attribute(VertexAttribute::CUSTOM0, 3, VertexBuffer::AttributeType::SHORT4)
            .attribute(VertexAttribute::CUSTOM1, 4, VertexBuffer::AttributeType::UBYTE4);
    model.vertices = builder.build(*_engine);
    model.vertices->setBufferAt(*_engine, 0, keep(std::move(shape->_at)));
    model.vertices->setBufferAt(*_engine, 1, keep(std::move(shape->_turn)));
    model.vertices->setBufferAt(*_engine, 2, keep(std::move(shape->_color)));
    if (model.fronts) {
        model.vertices->setBufferAt(*_engine, 3, keep(std::move(shape->_spots)));
        model.vertices->setBufferAt(*_engine, 4, keep(std::move(shape->_facts)));
    }
    model.indices = [self indices:std::move(shape->_order)];
    if (Glow& g = shape->_glow; !g.order.empty()) {
        model.lamps = VertexBuffer::Builder().vertexCount(uint32_t(g.at.size())).bufferCount(4)
            .attribute(VertexAttribute::POSITION, 0, VertexBuffer::AttributeType::FLOAT3)
            .attribute(VertexAttribute::COLOR, 1, VertexBuffer::AttributeType::UBYTE4).normalized(VertexAttribute::COLOR)
            .attribute(VertexAttribute::UV0, 2, VertexBuffer::AttributeType::FLOAT2)
            .attribute(VertexAttribute::CUSTOM0, 3, VertexBuffer::AttributeType::FLOAT2).build(*_engine);
        model.lamps->setBufferAt(*_engine, 0, keep(std::move(g.at)));
        model.lamps->setBufferAt(*_engine, 1, keep(std::move(g.tint)));
        model.lamps->setBufferAt(*_engine, 2, keep(std::move(g.corner)));
        model.lamps->setBufferAt(*_engine, 3, keep(std::move(g.size)));
        model.lampCount = g.order.size();
        model.lampOrder = [self indices:std::move(g.order)];
    }
    const int id = int(_models.size());
    _models.push_back(std::move(model));
    if (shape->_land) _layers[id] = [self copy:_models[id]];
    return id;
}

- (IndexBuffer *)indices:(std::vector<uint32_t>)order {
    auto* out = IndexBuffer::Builder().indexCount(uint32_t(order.size())).bufferType(IndexBuffer::IndexType::UINT).build(*_engine);
    out->setBuffer(*_engine, keep(std::move(order)));
    return out;
}

- (Copy)copy:(const Model &)model {
    auto& all = utils::EntityManager::get();
    Copy copy;
    for (const Part& p : model.parts) {
        Entity e = all.create();
        RenderableManager::Builder(1)
            .geometry(0, RenderableManager::PrimitiveType::TRIANGLES, model.vertices, model.indices, p.offset, p.count)
            .material(0, p.water ? _water : model.fronts ? _town : model.land ? _land : model.ring ? _ring : _boat)
            .boundingBox(p.box).castShadows(!p.water && !model.ring).receiveShadows(!model.ring).priority(4).culling(model.land)
            .channel(model.ring ? RING : model.land ? GROUND : BOATS).build(*_engine, e);
        _engine->getTransformManager().create(e);
        _scene->addEntity(e);
        copy.entities.push_back(e);
        _drawn.push_back(e);
    }
    if (!model.lampCount) return copy;
    // Each lamp, and its reflection in the water.
    for (float mirrored : { 1.0f, 0.0f }) {
        MaterialInstance* m = _lamp->createInstance();
        m->setParameter("mirrored", mirrored);
        m->setParameter("place", float4 { 0, 0, 0, 1 });
        m->setParameter("turned", float2 { 1, 0 });
        Entity e = all.create();
        RenderableManager::Builder(1)
            .geometry(0, RenderableManager::PrimitiveType::TRIANGLES, model.lamps, model.lampOrder, 0, model.lampCount)
            .material(0, m).culling(false).castShadows(false).receiveShadows(false).priority(6).channel(BOATS).build(*_engine, e);
        _scene->addEntity(e);
        copy.lights.push_back(e);
        copy.lamps.push_back(m);
        _drawn.push_back(e);
        _looks.push_back(m);
    }
    return copy;
}

- (void)show:(Copy &)copy as:(bool)shown {
    if (copy.shown == shown) return;
    copy.shown = shown;
    for (const auto* list : { &copy.entities, &copy.lights }) {
        if (shown) _scene->addEntities(list->data(), list->size());
        else _scene->removeEntities(list->data(), list->size());
    }
}

- (void)show:(int)land visible:(BOOL)visible { [self show:_layers[land] as:visible]; }

- (void)remove:(int)land {
    const auto at = _layers.find(land);
    if (at == _layers.end()) return;
    [self show:at->second as:false];
    const auto forget = [](auto& list, auto thing) { list.erase(std::remove(list.begin(), list.end(), thing), list.end()); };
    for (const auto* list : { &at->second.entities, &at->second.lights })
        for (Entity e : *list) {
            _engine->destroy(e);
            utils::EntityManager::get().destroy(e);
            forget(_drawn, e);
        }
    for (MaterialInstance* m : at->second.lamps) {
        _engine->destroy(m);
        forget(_looks, m);
    }
    _layers.erase(at);
    Model& model = _models[land];
    _engine->destroy(model.vertices);
    _engine->destroy(model.indices);
    if (model.lamps) _engine->destroy(model.lamps);
    if (model.lampOrder) _engine->destroy(model.lampOrder);
    model = {};
}

- (void)place:(const BayCopy *)copies count:(int)count {
    std::map<int, size_t> used;
    auto& all = _engine->getTransformManager();
    for (const BayCopy& c : std::vector<BayCopy>(copies, copies + count)) {
        auto& list = _boats[c.model];
        const size_t n = used[c.model]++;
        if (n == list.size()) list.push_back([self copy:_models[c.model]]);
        Copy& copy = list[n];
        [self show:copy as:true];
        const mat4f to = mat4f::translation(f3(c.position) * SCALE) * mat4f::rotation(c.turn, float3 { 0, 1, 0 }) * mat4f::scaling(c.scale * SCALE);
        for (Entity e : copy.entities) all.setTransform(all.getInstance(e), to);
        for (MaterialInstance* m : copy.lamps) {
            m->setParameter("place", float4 { f3(c.position), c.scale });
            m->setParameter("turned", float2 { std::cos(c.turn), std::sin(c.turn) });
        }
    }
    for (auto& [model, list] : _boats)
        for (size_t n = used[model]; n < list.size(); n++) [self show:list[n] as:false];
}

- (void)setLayer:(CAMetalLayer *)layer {
    if (layer == _layer) return;
    if (_chain) {
        _engine->destroy(_chain);
        _engine->flushAndWait();
    }
    _layer = layer;
    _chain = layer ? _engine->createSwapChain((__bridge void *)layer) : nullptr;
}

/// The sky that water and paint mirror: its colors by height, blurred more at each level. Made again only when the light changes.
- (void)sky:(const BayFrame &)f {
    if (_ambient && simd_equal(_lit.sky, f.sky) && simd_equal(_lit.ground, f.ground) && simd_equal(_lit.mist, f.mist)
        && simd_equal(_lit.thin, f.thin) && simd_equal(_lit.high, f.high)) return;
    _lit = f;
    if (!_mirror)
        _mirror = Texture::Builder().width(SKY).height(SKY).levels(SKY_LEVELS).sampler(Texture::Sampler::SAMPLER_CUBEMAP)
            .format(Texture::InternalFormat::RGBA16F).build(*_engine);
    const float3 thin = f3(f.thin), high = f3(f.high), mist = f3(f.mist);
    for (int level = 0, side = SKY; level < SKY_LEVELS; level++, side /= 2) {
        auto* texels = new std::vector<half4>();
        const float soft = 0.05f + 0.9f * level / (SKY_LEVELS - 1);
        for (int face = 0; face < 6; face++)
            for (int y = 0; y < side; y++)
                for (int x = 0; x < side; x++) {
                    const float a = (x + 0.5f) / side * 2 - 1, b = 1 - (y + 0.5f) / side * 2;
                    const float up = face == 2 ? 1 : face == 3 ? -1 : b, height = up / std::sqrt(1 + a * a + b * b);
                    const float3 c = mix(mix(mist, thin, smoothstep(-soft, 0.0f, height)), high, smoothstep(-soft / 2, 0.4f + soft, height));
                    texels->push_back(half4(float4 { c, 1 }));
                }
        _mirror->setImage(*_engine, level, 0, 0, 0, side, side, 6, Texture::PixelBufferDescriptor(texels->data(), texels->size() * sizeof(half4),
            Texture::Format::RGBA, Texture::Type::HALF, [](void*, size_t, void* u) { delete static_cast<std::vector<half4>*>(u); }, texels));
    }
    // A sky above and light off the ground below, as two harmonics.
    const float3 half = (f3(f.sky) + f3(f.ground)) / (2 * PI), tilt = (f3(f.sky) - f3(f.ground)) / (2 * PI);
    const float3 bands[4] = { half, tilt, float3(0), float3(0) };
    IndirectLight* last = _ambient;
    _ambient = IndirectLight::Builder().reflections(_mirror).irradiance(2, bands).intensity(1).build(*_engine);
    _scene->setIndirectLight(_ambient);
    if (last) _engine->destroy(last);
}

- (BOOL)draw:(BayFrame)f anyway:(BOOL)anyway {
    if (!_chain) return NO;
    const CGSize size = _layer.drawableSize;
    if (size.width < 1 || size.height < 1) return NO;
    [self aim:f width:size.width height:size.height];
    // False while the GPU is behind, and for good if it never reports an earlier frame as done: drawing drops that frame's fence.
    const bool ready = _renderer->beginFrame(_chain);
    if (!ready && !anyway) return NO;
    _renderer->render(_view);
    _renderer->endFrame();
    return ready;
}

- (void)finish { _engine->flushAndWait(1'000'000'000); }

- (NSData *)picture:(BayFrame)f width:(int)width height:(int)height {
    SwapChain* paper = _engine->createSwapChain(uint32_t(width), uint32_t(height), SwapChain::CONFIG_READABLE);
    [self aim:f width:width height:height];
    NSMutableData* out = [NSMutableData dataWithLength:size_t(width) * height * 4];
    // Drawn whether or not the GPU has caught up with the map.
    _renderer->beginFrame(paper);
    _renderer->render(_view);
    _renderer->readPixels(0, 0, width, height, Texture::PixelBufferDescriptor(out.mutableBytes, out.length, Texture::Format::RGBA, Texture::Type::UBYTE));
    _renderer->endFrame();
    _engine->destroy(paper);
    _engine->flushAndWait();
    return out;
}

/// Points the camera, and hands the light to the engine and the materials.
- (void)aim:(const BayFrame &)f width:(double)width height:(double)height {
    [self sky:f];
    _view->setViewport({ 0, 0, uint32_t(width), uint32_t(height) });
    const float3 eye = f3(f.eye);
    _camera->setModelMatrix(mat4f { float4 { f3(f.right), 0 }, float4 { f3(f.up), 0 }, float4 { f3(f.back), 0 }, float4 { eye * SCALE, 1 } });
    const float near = f.near * SCALE;
    const simd_float4 e = f.edges * near;
    _camera->setProjection(Camera::Projection::PERSPECTIVE, e.x, e.y, e.z, e.w, near, f.far * SCALE);

    auto& lights = _engine->getLightManager();
    const auto sun = lights.getInstance(_sun);
    LightManager::ShadowOptions shadow = lights.getShadowOptions(sun);
    shadow.shadowFar = f.shade * SCALE;
    // The map's shadows keep their texels in place on the ground as the camera moves.
    shadow.stable = !f.still;
    lights.setShadowOptions(sun, shadow);
    const float power = std::max({ f.key.x, f.key.y, f.key.z, 1e-4f });
    lights.setDirection(sun, -f3(f.toward));
    lights.setColor(sun, LinearColor(f3(f.key) / power));
    lights.setIntensity(sun, power);
    const float3 cloud = f3(f.key) * 0.13f + f3(f.sky) * 0.36f;
    for (MaterialInstance* m : { _land, _town, _boat, _ring, _water, _behind }) {
        m->setParameter("mistDense", f3(f.mist));
        m->setParameter("mistThin", f3(f.thin));
        m->setParameter("high", f3(f.high));
        m->setParameter("cloudLit", cloud);
        m->setParameter("cloudy", f.cloudy);
        m->setParameter("drift", float2 { -f.drift, f.drift * 0.4f });
        m->setParameter("lamps", f.lamps);
        m->setParameter("above", f.above);
        m->setParameter("toward", f3(f.toward));
    }
    _water->setParameter("ripple", f.ripple);
    for (MaterialInstance* m : { _land, _town }) {
        m->setParameter("ripple", f.ripple);
        m->setParameter("scene", f.scene);
    }

    // A pixel's size a metre from the camera.
    const float metres = (f.edges.w - f.edges.z) / float(height);
    const auto lamps = [&](const Copy& copy) {
        for (MaterialInstance* m : copy.lamps) {
            m->setParameter("right", f3(f.right));
            m->setParameter("up", f3(f.up));
            m->setParameter("eye", float4 { eye, 1 });
            m->setParameter("lamps", f.lamps);
            m->setParameter("ripple", f.ripple);
            m->setParameter("metresPerPixel", metres);
            m->setParameter("least", 2.5f * f.density);
        }
        // By day they are off: leave them out.
        for (Entity e : copy.lights) {
            auto& all = _engine->getRenderableManager();
            all.setLayerMask(all.getInstance(e), 0xff, f.lamps > 0 ? 1 : 0);
        }
    };
    for (const auto& [model, copy] : _layers) lamps(copy);
    for (const auto& [model, list] : _boats) for (const Copy& copy : list) if (copy.shown) lamps(copy);
}
@end

#endif
