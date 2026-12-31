#import <Foundation/Foundation.h>
#import <QuartzCore/QuartzCore.h>
#import <simd/simd.h>

NS_ASSUME_NONNULL_BEGIN

/// One picture's camera and light. Places are in the table's metres and colors are linear.
typedef struct {
    /// The camera's axes and its place. `back` is towards the viewer.
    simd_float3 right, up, back, eye;
    /// The view's left, right, bottom and top, in metres for each metre away.
    simd_float4 edges;
    /// The nearest and the farthest it draws, and how far shadows reach.
    float near, far, shade;
    /// One picture of a boat, not the map.
    bool still;
    /// Toward the sun or the moon, and what it, the sky and the ground give.
    simd_float3 toward, key, sky, ground;
    /// The two shades of the mist, and the sky well above the horizon.
    simd_float3 mist, thin, high;
    /// The lamps, from 0 by day to 1 after dark.
    float lamps;
    /// How much of the sky has clouds, how much they show from above, and how far they have drifted.
    float cloudy, above, drift;
    /// Seconds the water has been moving.
    float ripple;
    /// Which picture the top of Salesforce Tower starts with.
    float scene;
    /// Pixels a point.
    float density;
} BayFrame;

/// A model, where it stands and how large it is.
typedef struct {
    /// Its place in the list of models added.
    int model;
    simd_float3 position;
    float scale, turn;
} BayCopy;

/// A model made ready for the GPU. Making one takes a while and can be done on any thread.
NS_SWIFT_SENDABLE @interface BayShape : NSObject
/// Nine floats a vertex: a position, a normal and a linear color. `paints` are the linear colors that
/// light up or are water, each with its kind. `lamps` have eight floats each: a place, a color, a power and a size.
/// `spots` and `facts` are what each vertex's wall is (`BayWalls`), four 16-bit numbers and four bytes; nil when it isn't known.
- (instancetype)initWithVertices:(NSData *)vertices indices:(NSData *)indices paints:(NSData *)paints lamps:(NSData *)lamps
                           spots:(nullable NSData *)spots facts:(nullable NSData *)facts land:(BOOL)land;
- (instancetype)init NS_UNAVAILABLE;
@end

/// Draws the Bay with Filament, on the main thread.
NS_SWIFT_UI_ACTOR @interface BayEngine : NSObject
/// Nil when the device can't draw it. `waves` is a square of ripples, `side` texels wide.
+ (nullable instancetype)engineWithWaves:(NSData *)waves side:(int)side;
- (instancetype)init NS_UNAVAILABLE;

/// Returns the model's place in the list. One that is the picked boat's `ring` is flat and has no shadow.
- (int)add:(BayShape *)shape ring:(BOOL)ring;
/// Frees a part of the land. Its place in the list stays empty.
- (void)remove:(int)land;
/// A layer of the land appears or goes.
- (void)show:(int)land visible:(BOOL)visible;
/// The boats of the next pictures, in place of the ones before.
- (void)place:(const BayCopy *)copies count:(int)count;

/// Where frames go from now on; nil for nowhere.
@property (nonatomic, strong, nullable) CAMetalLayer *layer;
/// Draws into the layer. False when the GPU is still busy, and then the frame is drawn only if `anyway`.
- (BOOL)draw:(BayFrame)frame anyway:(BOOL)anyway;
/// Waits until the GPU has done everything asked of it, for a second at most.
- (void)finish;
/// One picture off screen, four bytes a pixel, or nil.
- (nullable NSData *)picture:(BayFrame)frame width:(int)width height:(int)height;
@end

NS_ASSUME_NONNULL_END
