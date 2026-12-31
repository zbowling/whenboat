import Foundation

/// The laser-scanned city over the 3D Bay's own land (docs/domain/content-packs.md):
/// blocks of tiles, each block with a model of its own, one for each of its tiles,
/// and finer ones, in the app for tiles near a dock and downloaded for the rest (`BayDetail`).
/// `BayCity` on Android has the same rules.
public struct BayCity: Sendable, Equatable, Decodable {
    /// A part of the land's file: one of its layers, or what the layer has `under` a block.
    struct Part: Sendable, Equatable, Decodable {
        var layer: String
        var under: Int?

        /// What the part is drawn as. Only a whole layer has lamps.
        var name: String { under.map { "\(layer) \($0)" } ?? layer }
    }

    /// A square of the map. `far` and `near` are the places of its models in the block's file.
    struct Tile: Sendable, Equatable, Decodable {
        /// Its middle, x and z in the table's metres.
        var at: [Double]
        var far: Int
        var near: Int?
        var tall: Double
        /// How many each model has.
        var triangles: [Int]
        /// The place in the block's file of what the walls of its `near` model are (`BayWalls`).
        var fronts: Int?
        /// Finer models that the app doesn't come with, each finer than the one before.
        var more: [More]?
    }

    struct More: Sendable, Equatable, Decodable {
        /// Which of the block's `detail` files it is in, and its place there.
        var file: Int
        var part: Int
        /// How far it is from the real thing, in real metres.
        var error: Double
        var triangles: Int
        /// What its walls are, in a file of its own.
        var fronts: Fronts?
    }

    struct Fronts: Sendable, Equatable, Decodable {
        /// Which of the block's `detail` files it is in, and its place there.
        var file: Int
        var part: Int
    }

    /// Its own model is the first in its file. `detail` is the files of finer models that the app doesn't come with.
    struct Block: Sendable, Equatable, Decodable {
        var file: String
        var triangles: Int
        var detail: [PackFile]?
        var tiles: [Tile]
    }

    var land: [Part]
    /// How much of the map's size the Bay Bridge has in each of its models. The land has the one at its full size.
    var bridge: [Double]
    var blocks: [Block]

    /// One model of the city, by its file and its place there.
    public struct Piece: Hashable, Sendable {
        public var file: String
        public var part: Int
        /// Which of the block's `detail` files it is in; nil when it is in the block's own.
        public var detail: Int?
        /// It has what its walls are, too.
        public var walled = false
    }

    static let bridge = "bridge"

    func valid(_ files: [String: PackFile]) -> Bool {
        !land.isEmpty && (bridge.isEmpty || files[Self.bridge] != nil)
            && land.allSatisfy { blocks.indices.contains($0.under ?? blocks.startIndex) || blocks.isEmpty && $0.under == nil }
            && blocks.allSatisfy { b in
                files[b.file] != nil && b.triangles >= 0 && !b.tiles.isEmpty && (b.detail ?? []).allSatisfy { PackFile.valid([b.file: $0]) }
                    && b.tiles.allSatisfy { t in
                        t.at.count == 2 && t.far > 0 && t.near ?? 1 > 0 && t.fronts ?? 1 > 0 && t.triangles.count == (t.near == nil ? 1 : 2)
                            && t.triangles.allSatisfy { $0 >= 0 }
                            && t.finer(in: b.detail?.count ?? 0)
                    }
            }
    }

    /// Whether a file has all the models that are looked for in it.
    func fits(_ pieces: BayPieces, in file: String) -> Bool {
        if file == Self.bridge { return pieces.count == bridge.count }
        return blocks.first { $0.file == file }?.tiles.allSatisfy { max($0.far, $0.near ?? 0, $0.fronts ?? 0) < pieces.count } == true
    }

    /// The file that is downloaded for a model; nil when the app comes with it.
    public func detail(of piece: Piece) -> PackFile? {
        piece.detail.flatMap { n in blocks.first { $0.file == piece.file }?.detail?[n] }
    }

    /// Where what a model's walls are is: a place in a downloaded file, or without one in the block's own.
    func fronts(of piece: Piece) -> (file: PackFile?, part: Int)? {
        guard piece.walled, let block = blocks.first(where: { $0.file == piece.file }) else { return nil }
        for tile in block.tiles {
            guard let detail = piece.detail else {
                if tile.near == piece.part { return tile.fronts.map { (nil, $0) } }
                continue
            }
            if let level = tile.more?.first(where: { $0.file == detail && $0.part == piece.part }) {
                return level.fronts.map { (block.detail?[$0.file], $0.part) }
            }
        }
        return nil
    }
}

extension BayCity {
    /// Half a tile, in the table's metres.
    private static let half = 0.01
    /// How far out of view a model is still drawn: its shadow may reach in.
    private static let margin = 0.004
    fileprivate static let metre = 1.0 / 36000
    /// How far the land's own model and each of the city's are from the real thing.
    private static let error = (land: 270 * metre, block: 42 * metre, far: 15 * metre)
    /// The same of a tile's `near` model.
    fileprivate static let near = 5 * metre
    /// The error that may show, in points.
    private static let seen = 6.0
    /// Farther out than this zoom there is only the land.
    private static let from = 2.1
    /// The bridge has its real size up to where a point is this wide, and the map's from the other.
    private static let real = (from: 6 * metre, to: 30 * metre)

    /// What a picture is seen from: the map's camera, or the one behind a shared card.
    public struct Look: Sendable {
        var eye: BayPoint
        var right: BayPoint
        var up: BayPoint
        var back: BayPoint
        /// The picture's left, right, bottom and top for each metre away.
        var edges: (left: Double, right: Double, bottom: Double, top: Double)
        /// Points a metre, a metre away.
        var points: Double
        var away: Double
        /// Only the land is drawn.
        var high = false

        public init(_ c: BayCamera) {
            (eye, right, up, back, edges, away) = (c.eye, c.right, c.up, c.back, c.edges, c.away)
            points = c.scale * c.away
            high = c.zoom < BayCity.from
        }

        /// `height` in points.
        public init(_ s: BayShot, aspect: Double, height: Double) {
            (eye, right, up, back, away) = (s.eye, s.right, s.up, s.back, s.distance)
            let lens = BayShot.lens
            edges = (-lens * aspect, lens * aspect, (-1 - BayShot.rise) * lens, (1 - BayShot.rise) * lens)
            points = height / (2 * lens)
        }

        /// The distance to a square of the map, `half` as wide as it is and `tall`; nil when none of it is in the picture.
        func distance(x: ClosedRange<Double>, z: ClosedRange<Double>, tall: Double) -> Double? {
            let m = BayCity.margin
            var outside = (0, 0, 0, 0, 0)
            for x in [x.lowerBound - m, x.upperBound + m] {
                for y in [0, tall + m] {
                    for z in [z.lowerBound - m, z.upperBound + m] {
                        let d = BayPoint(x, y, z) - eye
                        let (u, v, depth) = (d.dot(right), d.dot(up), -d.dot(back))
                        if depth <= 0 { outside.0 += 1 }
                        if u < edges.left * depth { outside.1 += 1 }
                        if u > edges.right * depth { outside.2 += 1 }
                        if v < edges.bottom * depth { outside.3 += 1 }
                        if v > edges.top * depth { outside.4 += 1 }
                    }
                }
            }
            guard max(outside.0, outside.1, outside.2, outside.3, outside.4) < 8 else { return nil }
            let near = { (v: Double, r: ClosedRange<Double>) in max(r.lowerBound - v, 0, v - r.upperBound) }
            let (dx, dy, dz) = (near(eye.x, x), near(eye.y, 0...tall), near(eye.z, z))
            return (dx * dx + dy * dy + dz * dz).squareRoot()
        }
    }

    /// What to draw now, and what to load for it, the most needed first.
    public struct Plan: Sendable, Equatable {
        public var show: [Piece] = []
        public var load: [Piece] = []
        /// Not drawn, but wanted again as soon as the view goes out.
        public var keep: [Piece] = []
        /// The names of the land's parts to leave out.
        public var hide: Set<String> = []
        /// The `detail` files the picture could use and the device doesn't have, the nearest first.
        public var fetch: [PackFile] = []
    }

    private struct Seen {
        var block: Int
        var distance: Double
        var tiles: [(tile: Tile, distance: Double)]
        /// It is close enough for its tiles.
        var open: Bool
    }

    /// The models for a picture, of no more than `most` triangles; `ready` tells which of them are here, and `has` which
    /// `detail` files are on the device. A model stays until every finer one that replaces it is here, so that no hole opens.
    /// Flow: docs/flows/live-boats.md#draw-the-city-as-finely-as-it-shows
    public func plan(_ look: Look, most: Int, ready: (Piece) -> Bool, has: (PackFile) -> Bool = { _ in false }) -> Plan {
        var plan = Plan()
        span(look, &plan, ready)
        guard !look.high else { return plan }
        let shows = { (error: Double, distance: Double) in error * look.points > Self.seen * distance }
        var left = most
        var blocks: [Seen] = blocks.enumerated().compactMap { n, block in
            let tiles = block.tiles.compactMap { t in
                look.distance(
                    x: t.at[0] - Self.half...t.at[0] + Self.half, z: t.at[1] - Self.half...t.at[1] + Self.half, tall: t.tall
                ).map { (tile: t, distance: $0) }
            }
            guard let distance = tiles.map(\.distance).min(), shows(Self.error.land, distance) else { return nil }
            return Seen(block: n, distance: distance, tiles: tiles, open: false)
        }
        // The nearest first: they get the detail while it lasts.
        blocks.sort { ($0.distance, $0.block) < ($1.distance, $1.block) }
        left -= blocks.reduce(0) { $0 + self.blocks[$1.block].triangles }
        for i in blocks.indices where shows(Self.error.block, blocks[i].distance) {
            let more = blocks[i].tiles.reduce(0) { $0 + $1.tile.triangles[0] } - self.blocks[blocks[i].block].triangles
            guard more <= left else { break }
            blocks[i].open = true
            left -= more
        }
        let finer = fine(blocks, look, left, &plan, has)
        var later: (far: [Piece], near: [Piece]) = ([], [])
        for seen in blocks {
            let block = self.blocks[seen.block]
            let whole = Piece(file: block.file, part: 0)
            var tiles: [Piece] = []
            for (tile, _) in seen.tiles {
                let far = Piece(file: block.file, part: tile.far)
                let chosen = finer[far] ?? []
                if let here = (chosen + [far]).first(where: ready) {
                    tiles.append(here)
                } else if seen.open {
                    later.far.append(far)
                }
                if let near = chosen.first, !ready(near) { later.near.append(near) }
            }
            if ready(whole) { plan.keep.append(whole) } else { plan.load.append(whole) }
            if tiles.count == seen.tiles.count, seen.open || !ready(whole) {
                plan.show += tiles
            } else if ready(whole) {
                plan.show.append(whole)
            } else {
                continue
            }
            for part in land where part.under == seen.block { plan.hide.insert(part.name) }
        }
        plan.load += later.far + later.near
        return plan
    }

    /// The finer models of the nearest tiles by their far one, the finest first, while there are triangles `left`. Those that
    /// aren't on the device take none from the others: they are for `Plan.fetch`.
    private func fine(_ blocks: [Seen], _ look: Look, _ left: Int, _ plan: inout Plan, _ has: (PackFile) -> Bool) -> [Piece: [Piece]] {
        var finer: [Piece: [Piece]] = [:]
        var (left, wished) = (left, left)
        let tiles = blocks.filter(\.open).flatMap { b in b.tiles.map { ($0.tile, $0.distance, self.blocks[b.block]) } }
        for (tile, distance, block) in tiles.sorted(by: { $0.1 < $1.1 }) {
            var chosen: [Piece] = []
            var (error, spent, wish, full) = (Self.error.far, 0, 0, false)
            for level in tile.levels(in: block) where !full && error * look.points > Self.seen * distance {
                let more = level.triangles - tile.triangles[0]
                // What the walls are is small, and comes first, so that a model is seldom read twice.
                if let walls = level.walls, !has(walls), more <= wished, !plan.fetch.contains(walls) { plan.fetch.append(walls) }
                if let file = level.file, !has(file) {
                    if more <= wished, !plan.fetch.contains(file) { plan.fetch.append(file) }
                } else if more <= left {
                    chosen.insert(level.piece, at: 0)
                    // The one with plain walls stays until the other is here.
                    if level.walled, level.walls.map(has) ?? true {
                        chosen.insert(
                            BayCity.Piece(file: level.piece.file, part: level.piece.part, detail: level.piece.detail, walled: true), at: 0)
                    }
                    spent = more
                } else {
                    full = true
                }
                (error, wish) = (level.error, more)
            }
            finer[Piece(file: block.file, part: tile.far)] = chosen
            left -= spent
            wished -= wish
            if full { break }
        }
        return finer
    }

    /// The Bay Bridge, which grows as the view goes out so that it can still be seen.
    private func span(_ look: Look, _ plan: inout Plan, _ ready: (Piece) -> Bool) {
        let point = look.away / look.points
        let share = min(1, max(0, (point - Self.real.from) / (Self.real.to - Self.real.from)))
        guard let near = bridge.indices.min(by: { abs(bridge[$0] - share) < abs(bridge[$1] - share) }),
            abs(bridge[near] - share) < 1 - share
        else { return }
        let piece = Piece(file: Self.bridge, part: near)
        if !ready(piece) { plan.load.append(piece) }
        // Until it is here, another of its sizes is nearer the right one than the land's.
        let here = bridge.indices.filter { ready(Piece(file: Self.bridge, part: $0)) }
        guard let shown = here.min(by: { abs(bridge[$0] - share) < abs(bridge[$1] - share) }) else { return }
        plan.show.append(Piece(file: Self.bridge, part: shown))
        plan.hide.insert(Self.bridge)
    }
}

extension BayCity.Tile {
    /// One of its models finer than the far one, and the files to download for it and for what its walls are. `error` in
    /// the table's metres.
    fileprivate struct Level {
        var piece: BayCity.Piece
        var file: PackFile?
        var triangles: Int
        var error: Double
        var walled: Bool
        var walls: PackFile?
    }

    /// Wherever they are, each finer than the one before.
    fileprivate func levels(in block: BayCity.Block) -> [Level] {
        let own = near.map {
            Level(
                piece: .init(file: block.file, part: $0), file: nil, triangles: triangles[1], error: BayCity.near, walled: fronts != nil,
                walls: nil)
        }
        return [own].compactMap { $0 }
            + (more ?? []).map { m in
                Level(
                    piece: .init(file: block.file, part: m.part, detail: m.file), file: block.detail?[m.file], triangles: m.triangles,
                    error: m.error * BayCity.metre, walled: m.fronts != nil, walls: m.fronts.flatMap { block.detail?[$0.file] })
            }
    }

    /// Whether what it has `more` of is in one of `files`, each finer than the one before.
    fileprivate func finer(in files: Int) -> Bool {
        var last = near == nil ? .infinity : BayCity.near / BayCity.metre
        return (more ?? []).allSatisfy { m in
            defer { last = m.error }
            return (0..<files).contains(m.file) && (0..<files).contains(m.fronts?.file ?? m.file) && m.fronts?.part ?? 0 >= 0 && m.part >= 0
                && m.triangles >= 0 && m.error >= 0 && m.error < last
        }
    }
}

/// Which of the city's models are held, being read or no longer needed, for a renderer that keeps them on the GPU.
/// `BayShelf` on Android has the same rules.
public struct BayShelf: Sendable {
    /// How many are read at once.
    private static let atOnce = 3

    /// The triangles held at most, unless a picture needs more.
    private let room: Int
    private var held: [BayCity.Piece: (triangles: Int, used: Int)] = [:]
    private var reading: Set<BayCity.Piece> = []
    /// Damaged ones aren't asked for again.
    private var bad: Set<BayCity.Piece> = []
    private var turn = 0

    public init(room: Int) { self.room = room }

    public func holds(_ piece: BayCity.Piece) -> Bool { held[piece] != nil }
    /// Something is on its way.
    public var busy: Bool { !reading.isEmpty }

    /// Takes note of what a picture uses. Returns what to read now, and what to let go: the longest unused first.
    public mutating func take(_ plan: BayCity.Plan) -> (read: [BayCity.Piece], drop: [BayCity.Piece]) {
        turn += 1
        for piece in plan.show + plan.keep { held[piece]?.used = turn }
        let read = Array(plan.load.filter { !reading.contains($0) && !bad.contains($0) }.prefix(max(0, Self.atOnce - reading.count)))
        reading.formUnion(read)
        var total = held.values.reduce(0) { $0 + $1.triangles }
        var drop: [BayCity.Piece] = []
        for (piece, about) in held.sorted(by: { $0.value.used < $1.value.used }) where total > room && about.used < turn {
            drop.append(piece)
            held[piece] = nil
            total -= about.triangles
        }
        return (read, drop)
    }

    /// A model has been read; nil for one that can't be.
    public mutating func put(_ piece: BayCity.Piece, triangles: Int?) {
        reading.remove(piece)
        if let triangles { held[piece] = (triangles, turn) } else { bad.insert(piece) }
    }
    /// One that couldn't be read and may come again.
    public mutating func skip(_ piece: BayCity.Piece) { reading.remove(piece) }
}
