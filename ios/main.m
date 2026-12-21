// 달숨 iOS 래퍼.
//
// 화면은 WKWebView 하나에 싣는다. 앱 꾸러미 안의 www/ 폴더를 dalsum://app/ 주소로 내주고,
// 소리·읽어 주기·알림·저장 같은 기기 기능을 화면 쪽 코드(web/src/platform.js)와 이어 준다.
//
// 소리는 화면이 아니라 여기서 낸다. iOS에서는 화면 안의 Web Audio가 무음 스위치에 묻히고, 화면이 꺼지면 끊기며,
// 화면 쪽 코드 자체가 멈출 수 있기 때문이다. 그래서 화면은 "엔진 시계로 몇 초에 무엇을"이라는 계획만 넘기고,
// 이 파일이 그 계획대로 재생한다. 엔진 시계는 멈춤 동안 서 있는 시계다.
//
// 화면과 주고받는 약속(메서드 이름·응답·알림)은 tools/fake-ios.js 가 똑같이 흉내 내고, tools/test-ios.mjs 가 그 약속을 시험한다.
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>
#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>
#import <UserNotifications/UserNotifications.h>
#import <QuartzCore/QuartzCore.h>

static NSString *const DSHome = @"dalsum://app/index.html";

static double DSNow(void) { return CACurrentMediaTime(); }
static double DSWallMs(void) { return [[NSDate date] timeIntervalSince1970] * 1000.0; }
static double DSNum(id v, double d) {
    if (![v isKindOfClass:[NSNumber class]]) return d;
    double x = [(NSNumber *)v doubleValue];
    return isfinite(x) ? x : d;
}
static BOOL DSBool(id v) { return [v isKindOfClass:[NSNumber class]] && [(NSNumber *)v boolValue]; }
static NSString *DSStr(id v) { return [v isKindOfClass:[NSString class]] ? (NSString *)v : nil; }
static NSArray *DSArr(id v) { return [v isKindOfClass:[NSArray class]] ? (NSArray *)v : @[]; }
static NSDictionary *DSDict(id v) { return [v isKindOfClass:[NSDictionary class]] ? (NSDictionary *)v : nil; }
static double DSClamp(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }
static void DSMain(dispatch_block_t work) { if ([NSThread isMainThread]) work(); else dispatch_async(dispatch_get_main_queue(), work); }

// 화면에 넘길 값을 자바스크립트 식으로 바꾼다
static NSString *DSJSON(id obj) {
    if (!obj || ![NSJSONSerialization isValidJSONObject:obj]) return @"null";
    NSData *d = [NSJSONSerialization dataWithJSONObject:obj options:0 error:nil];
    NSString *s = d ? [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding] : nil;
    if (!s) return @"null";
    // JSON은 그대로 자바스크립트 식이 되지만, 줄 구분 문자 두 개는 문자열을 끊을 수 있어 풀어 쓴다
    s = [s stringByReplacingOccurrencesOfString:@" " withString:@"\\u2028"];
    return [s stringByReplacingOccurrencesOfString:@" " withString:@"\\u2029"];
}
static NSString *DSJSString(NSString *s) {
    NSString *a = DSJSON(@[ s ?: @"" ]);
    return a.length >= 2 ? [a substringWithRange:NSMakeRange(1, a.length - 2)] : @"\"\"";
}
static NSString *DSJSValue(id v) {
    NSString *a = DSJSON(@[ v ?: [NSNull null] ]);
    return a.length >= 2 ? [a substringWithRange:NSMakeRange(1, a.length - 2)] : @"null";
}
static UIColor *DSColor(NSString *hex) {
    if (hex.length != 7 || ![hex hasPrefix:@"#"]) return nil;
    unsigned int v = 0;
    NSScanner *sc = [NSScanner scannerWithString:[hex substringFromIndex:1]];
    if (![sc scanHexInt:&v] || !sc.isAtEnd) return nil;
    return [UIColor colorWithRed:((v >> 16) & 255) / 255.0 green:((v >> 8) & 255) / 255.0 blue:(v & 255) / 255.0 alpha:1];
}
// 소리 파일 이름으로 쓸 수 있는 열쇠인가(영문·숫자·밑줄·붙임표만)
static BOOL DSKeyOK(NSString *k) {
    if (k.length == 0 || k.length > 80) return NO;
    static NSCharacterSet *bad;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ bad = [[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-"] invertedSet]; });
    return [k rangeOfCharacterFromSet:bad].location == NSNotFound;
}

#pragma mark - 화면 파일 내주기

@interface DSSchemeHandler : NSObject <WKURLSchemeHandler>
@end

@implementation DSSchemeHandler
static NSString *DSMime(NSString *ext) {
    static NSDictionary *map;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        map = @{ @"html": @"text/html; charset=utf-8", @"js": @"text/javascript; charset=utf-8", @"css": @"text/css; charset=utf-8",
                 @"json": @"application/json; charset=utf-8", @"webmanifest": @"application/manifest+json; charset=utf-8",
                 @"png": @"image/png", @"webp": @"image/webp", @"svg": @"image/svg+xml", @"ico": @"image/x-icon", @"woff2": @"font/woff2", @"txt": @"text/plain; charset=utf-8" };
    });
    return map[ext.lowercaseString] ?: @"application/octet-stream";
}
- (void)webView:(WKWebView *)webView startURLSchemeTask:(id<WKURLSchemeTask>)task {
    NSURL *url = task.request.URL;
    NSString *path = url.path;
    if (path.length == 0 || [path isEqualToString:@"/"]) path = @"/index.html";
    NSString *root = [[[NSBundle mainBundle] resourcePath] stringByAppendingPathComponent:@"www"];
    NSString *full = [[root stringByAppendingPathComponent:path] stringByStandardizingPath];
    NSData *data = nil;
    // www/ 밖으로 나가는 경로는 내주지 않는다
    if ([url.host isEqualToString:@"app"] && [full hasPrefix:[root stringByAppendingString:@"/"]]) data = [NSData dataWithContentsOfFile:full options:NSDataReadingMappedIfSafe error:nil];
    if (!data) { [task didFailWithError:[NSError errorWithDomain:NSURLErrorDomain code:NSURLErrorFileDoesNotExist userInfo:nil]]; return; }
    NSDictionary *headers = @{ @"Content-Type": DSMime(full.pathExtension), @"Content-Length": [NSString stringWithFormat:@"%lu", (unsigned long)data.length], @"Cache-Control": @"no-cache" };
    NSHTTPURLResponse *resp = [[NSHTTPURLResponse alloc] initWithURL:url statusCode:200 HTTPVersion:@"HTTP/1.1" headerFields:headers];
    [task didReceiveResponse:resp];
    [task didReceiveData:data];
    [task didFinish];
}
- (void)webView:(WKWebView *)webView stopURLSchemeTask:(id<WKURLSchemeTask>)task {}
@end

#pragma mark - 소리 엔진

@interface DSAudio : NSObject <AVSpeechSynthesizerDelegate>
@property (nonatomic, copy) void (^emit)(NSString *ev, NSDictionary *data);
@property (nonatomic, readonly) BOOL sessionActive;
- (NSDictionary *)stamp:(NSDictionary *)extra;
- (NSDictionary *)snapshot;
- (NSDictionary *)has:(NSArray *)keys;
- (BOOL)put:(NSString *)key part:(NSInteger)part last:(BOOL)last b64:(NSString *)b64;
- (NSArray *)mix:(NSArray *)items fade:(double)fade seq:(NSInteger)seq;
- (void)stopAll:(double)fade seq:(NSInteger)seq;
- (void)setAmb:(double)vol sec:(double)sec;
- (void)fx:(NSArray *)items;
- (void)cancelFx;
- (void)setFade:(NSDictionary *)plan;
- (void)cancelFade;
- (NSDictionary *)fadeState;
- (void)suspend;
- (void)resume;
- (NSArray *)voices:(NSString *)langTag;
- (NSDictionary *)ttsPlay:(NSDictionary *)a;
- (void)ttsStop;
- (void)ttsSetEnd:(NSDictionary *)end;
- (void)sessionStart:(NSDictionary *)a;
- (void)sessionUpdate:(NSDictionary *)a;
- (void)sessionStop;
- (void)sessionPause;
- (void)sessionResume;
- (NSDictionary *)last;
- (void)hardStop;
@end

@implementation DSAudio {
    // 엔진 시계: 재생 중에만 흐른다
    double _base, _start, _idleSince;
    BOOL _running;
    // 오디오 세션
    BOOL _configured, _sessionOn, _interrupted;
    // 배경음: 소리 id → { players: [AVAudioPlayer], vol: 음량 }
    NSMutableDictionary<NSString *, NSMutableDictionary *> *_loops;
    NSMutableArray<AVAudioPlayer *> *_dying;   // 꺼지는 중인 배경음
    NSInteger _mixSeq;
    double _amb;
    // 종·신호음
    NSMutableArray<NSDictionary *> *_fx;             // 아직 울리지 않은 예약 {key, at, vol, mark?}
    NSMutableArray<NSMutableDictionary *> *_fxLive;  // 재생기에 넘긴 것 {p, at, end, mark?, paused?}
    NSMutableDictionary<NSString *, NSNumber *> *_fxSeen;   // 같은 예약이 두 번 와도 한 번만 울리기 위한 표(예약 이름 → 울릴 때)
    // 서서히 줄이고 끝내는 계획 {at, fade, ref?}
    NSDictionary *_fade;
    BOOL _fading;
    dispatch_source_t _pump;
    AVAudioPlayer *_keep;   // 시계가 흐르는 동안 앱이 잠들지 않게 하는 무음
    // 재생 한 번(명상 한 편·배경음 한 번)
    BOOL _active, _paused, _stopped;
    NSString *_sid, *_title, *_sub;
    NSNumber *_endRef;
    double _endedWall;
    // 읽어 주기: 한 문장씩 맡기고, 문장 사이의 쉼은 엔진 시계로 잰다
    AVSpeechSynthesizer *_synth;
    AVSpeechSynthesisVoice *_ttsVoice;
    NSArray *_ttsItems;
    NSInteger _ttsIndex, _ttsNext;
    NSNumber *_ttsDue;          // 다음 문장(_ttsNext)을 읽기 시작할 엔진 시각
    float _ttsRate, _ttsPitch, _ttsVolume;
    NSDictionary *_ttsEndPlan;
    NSNumber *_ttsEndAt;
    double _ttsEndWall, _uttClock, _uttDeadline, _uttStartBy;
    BOOL _speaking, _uttTainted, _uttStarted;
}

- (instancetype)init {
    if ((self = [super init])) {
        _loops = [NSMutableDictionary dictionary];
        _dying = [NSMutableArray array];
        _fx = [NSMutableArray array];
        _fxLive = [NSMutableArray array];
        _fxSeen = [NSMutableDictionary dictionary];
        _amb = 0.6;
        _idleSince = -1;
        _sid = @"";
        [[NSFileManager defaultManager] createDirectoryAtPath:[self dir] withIntermediateDirectories:YES attributes:nil error:nil];
        NSNotificationCenter *nc = [NSNotificationCenter defaultCenter];
        [nc addObserver:self selector:@selector(onInterruption:) name:AVAudioSessionInterruptionNotification object:nil];
        [nc addObserver:self selector:@selector(onRouteChange:) name:AVAudioSessionRouteChangeNotification object:nil];
        [nc addObserver:self selector:@selector(onMediaReset:) name:AVAudioSessionMediaServicesWereResetNotification object:nil];
        [self setupRemote];
        // 0.05초마다 예약을 살핀다. 시계가 서 있으면 아무 일도 하지 않는다.
        _pump = dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER, 0, 0, dispatch_get_main_queue());
        dispatch_source_set_timer(_pump, dispatch_time(DISPATCH_TIME_NOW, 0), 50 * NSEC_PER_MSEC, 5 * NSEC_PER_MSEC);
        __weak DSAudio *weak = self;
        dispatch_source_set_event_handler(_pump, ^{ [weak pump]; });
        dispatch_resume(_pump);
    }
    return self;
}

#pragma mark 시계와 오디오 세션

- (double)clock { return _base + (_running ? DSNow() - _start : 0); }
- (void)setRunning:(BOOL)on { if (on == _running) return; _base = [self clock]; _start = DSNow(); _running = on; }
// 모든 응답과 알림에 붙이는 지금 상태. 화면은 이것으로 제 시계와 켜진 소리 목록을 맞춘다.
- (NSDictionary *)stamp:(NSDictionary *)extra {
    NSMutableDictionary *d = [NSMutableDictionary dictionaryWithDictionary:extra ?: @{}];
    d[@"clock"] = @([self clock]);
    d[@"running"] = @(_running);
    d[@"loops"] = _loops.allKeys;
    d[@"mixSeq"] = @(_mixSeq);
    d[@"endedWall"] = @(_endedWall);
    return d;
}
// 화면에 알린다. 앱이 뒤에 있으면 화면 쪽 코드가 멈춰 있으므로 보내지 않고, 다시 앞에 올 때 지금 상태를 한 번에 알려 준다(snapshot).
- (void)send:(NSString *)ev data:(NSDictionary *)data {
    if (!self.emit) return;
    if ([UIApplication sharedApplication].applicationState == UIApplicationStateBackground) return;
    self.emit(ev, [self stamp:data]);
}
- (void)activate {
    AVAudioSession *s = [AVAudioSession sharedInstance];
    if (!_configured) _configured = [s setCategory:AVAudioSessionCategoryPlayback mode:AVAudioSessionModeDefault options:0 error:nil];
    if (!_sessionOn) _sessionOn = [s setActive:YES error:nil];
}
- (void)deactivate {
    if (!_sessionOn) return;
    _sessionOn = NO;
    [[AVAudioSession sharedInstance] setActive:NO withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation error:nil];
}

#pragma mark 소리 파일

- (NSString *)dir {
    NSString *caches = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES).firstObject;
    return [caches stringByAppendingPathComponent:@"dalsum-audio"];
}
- (NSString *)pathFor:(NSString *)key { return [[self dir] stringByAppendingPathComponent:[key stringByAppendingString:@".wav"]]; }
- (BOOL)hasKey:(NSString *)key {
    if (!DSKeyOK(key)) return NO;
    NSDictionary *at = [[NSFileManager defaultManager] attributesOfItemAtPath:[self pathFor:key] error:nil];
    return at && [at fileSize] > 44;
}
- (NSDictionary *)has:(NSArray *)keys {
    NSMutableDictionary *have = [NSMutableDictionary dictionary];
    for (id k in keys) { NSString *key = DSStr(k); if (key) have[key] = @([self hasKey:key]); }
    return have;
}
// 화면이 계산한 소리(16비트 WAV)를 조각조각 받아 파일로 쌓는다. 마지막 조각까지 온 뒤에야 제 이름을 얻는다.
- (BOOL)put:(NSString *)key part:(NSInteger)part last:(BOOL)last b64:(NSString *)b64 {
    if (!DSKeyOK(key) || !b64) return NO;
    NSData *d = [[NSData alloc] initWithBase64EncodedString:b64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
    if (!d) return NO;
    NSFileManager *fm = [NSFileManager defaultManager];
    [fm createDirectoryAtPath:[self dir] withIntermediateDirectories:YES attributes:nil error:nil];
    NSString *dst = [self pathFor:key], *tmp = [dst stringByAppendingString:@".part"];
    if (part == 0) {
        [fm removeItemAtPath:tmp error:nil];
        if (![d writeToFile:tmp atomically:NO]) return NO;
    } else {
        NSFileHandle *h = [NSFileHandle fileHandleForWritingAtPath:tmp];
        if (!h) return NO;
        unsigned long long off = 0;
        BOOL ok = [h seekToEndReturningOffset:&off error:nil] && [h writeData:d error:nil];
        [h closeAndReturnError:nil];
        if (!ok) return NO;
    }
    if (!last) return YES;
    [fm removeItemAtPath:dst error:nil];
    return [fm moveItemAtPath:tmp toPath:dst error:nil];
}
- (AVAudioPlayer *)playerFor:(NSString *)key {
    if (![self hasKey:key]) return nil;
    AVAudioPlayer *p = [[AVAudioPlayer alloc] initWithContentsOfURL:[NSURL fileURLWithPath:[self pathFor:key]] error:nil];
    [p prepareToPlay];
    return p;
}

#pragma mark 배경음

- (float)loopVol:(double)vol { return (float)DSClamp(vol * _amb, 0, 1); }
// 줄이는 중이면 지금 있어야 할 크기에서부터 이어 줄인다
- (void)applyFade:(double)c {
    double at = DSNum(_fade[@"at"], c), fade = MAX(0.05, DSNum(_fade[@"fade"], 1));
    double left = at + fade - c, k = DSClamp(left / fade, 0, 1);
    for (NSDictionary *l in _loops.allValues) for (AVAudioPlayer *p in l[@"players"]) {
        p.volume = [self loopVol:DSNum(l[@"vol"], 1)] * (float)k;
        [p setVolume:0 fadeDuration:MAX(0.05, left)];
    }
}
- (void)restoreLoopVolumes {
    for (NSDictionary *l in _loops.allValues) for (AVAudioPlayer *p in l[@"players"]) [p setVolume:[self loopVol:DSNum(l[@"vol"], 1)] fadeDuration:0.3];
}
// 지금 틀어야 할 배경음 목록. 이 목록과 똑같아지도록 켜고 끈다. 파일이 없는 소리는 돌려보낸다(화면이 다시 만들어 보낸다).
- (NSArray *)mix:(NSArray *)items fade:(double)fade seq:(NSInteger)seq {
    _mixSeq = seq;
    fade = DSClamp(fade, 0.05, 30);
    NSMutableArray *missing = [NSMutableArray array];
    NSMutableSet *want = [NSMutableSet set], *fresh = [NSMutableSet set];
    for (id raw in items) {
        NSDictionary *it = DSDict(raw);
        NSString *sid = DSStr(it[@"id"]);
        if (!sid) continue;
        double vol = DSClamp(DSNum(it[@"vol"], 1), 0, 1);
        NSMutableDictionary *cur = _loops[sid];
        if (cur) { cur[@"vol"] = @(vol); [want addObject:sid]; continue; }
        NSArray *files = DSArr(it[@"files"]);
        NSMutableArray *players = [NSMutableArray array];
        for (id k in files) { AVAudioPlayer *p = [self playerFor:DSStr(k)]; if (p) [players addObject:p]; }
        if (files.count == 0 || players.count != files.count) { [missing addObject:sid]; continue; }
        for (AVAudioPlayer *p in players) { p.numberOfLoops = -1; p.volume = 0; }
        _loops[sid] = [@{ @"players": players, @"vol": @(vol) } mutableCopy];
        [want addObject:sid];
        [fresh addObject:sid];
    }
    for (NSString *sid in _loops.allKeys) if (![want containsObject:sid]) [self stopLoop:sid fade:fade];
    if (_loops.count && !_running && !_paused) [self resumeAll];   // 쉬고 있었으면 깨어난다
    if (!_running) return missing;   // 멈춰 있는 동안에는 준비만 해 두고, 이을 때 함께 튼다
    for (NSString *sid in _loops) {
        NSDictionary *l = _loops[sid];
        for (AVAudioPlayer *p in l[@"players"]) {
            if (!p.isPlaying) [p play];
            if (!_fading) [p setVolume:[self loopVol:DSNum(l[@"vol"], 1)] fadeDuration:[fresh containsObject:sid] ? fade : 0.3];
        }
    }
    if (_fading && _fade) [self applyFade:[self clock]];
    return missing;
}
- (void)stopLoop:(NSString *)sid fade:(double)fade {
    NSDictionary *l = _loops[sid];
    if (!l) return;
    [_loops removeObjectForKey:sid];
    fade = _running ? DSClamp(fade, 0.05, 30) : 0.05;
    __weak DSAudio *weak = self;
    for (AVAudioPlayer *p in l[@"players"]) {
        [p setVolume:0 fadeDuration:fade];
        [_dying addObject:p];
        dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((fade + 0.1) * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
            DSAudio *me = weak;
            [p stop];
            if (me) [me->_dying removeObjectIdenticalTo:p];
        });
    }
}
- (void)stopAll:(double)fade seq:(NSInteger)seq {
    _mixSeq = seq;
    for (NSString *sid in _loops.allKeys) [self stopLoop:sid fade:fade];
}
- (void)setAmb:(double)vol sec:(double)sec {
    _amb = DSClamp(vol, 0, 1);
    if (_fading) return;
    for (NSDictionary *l in _loops.allValues) for (AVAudioPlayer *p in l[@"players"]) [p setVolume:[self loopVol:DSNum(l[@"vol"], 1)] fadeDuration:DSClamp(sec, 0.02, 5)];
}

#pragma mark 종·신호음

// items: [{key, at, vol}] — at은 엔진 시계 시각(0이면 지금). 같은 예약이 다시 와도 한 번만 울리고, 한참 지난 것은 울리지 않는다.
- (void)fx:(NSArray *)items {
    if (items.count && !_running && !_paused) [self resumeAll];
    double c = [self clock];
    if (_fxSeen.count > 400) {   // 한참 전에 울린 것의 표시는 지운다(그만큼 지난 예약은 어차피 받지 않는다)
        for (NSString *m in _fxSeen.allKeys) if (_fxSeen[m].doubleValue < c - 5.0) [_fxSeen removeObjectForKey:m];
    }
    for (id raw in items) {
        NSDictionary *it = DSDict(raw);
        NSString *key = DSStr(it[@"key"]);
        if (![self hasKey:key]) continue;
        double at = DSNum(it[@"at"], 0), vol = DSClamp(DSNum(it[@"vol"], 0.5), 0, 1);
        if (at <= 0) { [_fx addObject:@{ @"key": key, @"at": @(c), @"vol": @(vol) }]; continue; }
        if (at < c - 1.0) continue;
        NSString *mark = [NSString stringWithFormat:@"%@@%.3f", key, at];
        if (_fxSeen[mark]) continue;
        _fxSeen[mark] = @(at);
        [_fx addObject:@{ @"key": key, @"at": @(at), @"vol": @(vol), @"mark": mark }];
    }
    [self pump];
}
// 예약을 거둔다. 아직 울리지 않은 것은 표시도 지워서 같은 예약을 다시 받을 수 있게 하고,
// 이미 울린 것의 표시는 남겨서 같은 종이 두 번 울리지 않게 한다.
- (void)dropFx {
    double c = [self clock];
    for (NSDictionary *it in _fx) if (it[@"mark"]) [_fxSeen removeObjectForKey:it[@"mark"]];
    [_fx removeAllObjects];
    for (NSDictionary *e in _fxLive) {
        if (e[@"mark"] && DSNum(e[@"at"], 0) > c) [_fxSeen removeObjectForKey:e[@"mark"]];
        [(AVAudioPlayer *)e[@"p"] stop];
    }
    [_fxLive removeAllObjects];
}
- (void)cancelFx { [self dropFx]; }
- (void)startFx:(NSDictionary *)it clock:(double)c {
    AVAudioPlayer *p = [self playerFor:it[@"key"]];
    if (!p) return;
    p.volume = (float)DSNum(it[@"vol"], 0.5);
    double at = DSNum(it[@"at"], c), delay = at - c;
    if (delay > 0.02) [p playAtTime:p.deviceCurrentTime + delay]; else { delay = 0; [p play]; }
    NSMutableDictionary *e = [@{ @"p": p, @"at": @(at), @"end": @(c + delay + p.duration + 0.3) } mutableCopy];
    if (it[@"mark"]) e[@"mark"] = it[@"mark"];
    [_fxLive addObject:e];
}

#pragma mark 줄이고 끝내기

// plan: {at, fade, ref?} — 엔진 시계 at초부터 fade초에 걸쳐 배경음을 줄이고 끈 뒤 재생을 마친다.
// ref가 있으면 그때가 명상이 실제로 끝난 때다(자유 명상·호흡의 정해진 길이, 안내 명상의 마지막 문장).
- (void)setFade:(NSDictionary *)plan {
    double at = DSNum(plan[@"at"], -1), fade = DSClamp(DSNum(plan[@"fade"], 0), 0.05, 900);
    if (at < 0) { [self cancelFade]; return; }
    NSDictionary *cur = _fade;
    // 같은 계획이 다시 오면(화면이 깨어나 확인차 보내는 경우) 줄이던 것을 그대로 잇는다
    BOOL same = cur && fabs(DSNum(cur[@"at"], -1) - at) < 0.05 && fabs(DSNum(cur[@"fade"], -1) - fade) < 0.05;
    NSMutableDictionary *f = [@{ @"at": @(at), @"fade": @(fade) } mutableCopy];
    NSNumber *ref = [plan[@"ref"] isKindOfClass:[NSNumber class]] ? plan[@"ref"] : (same ? cur[@"ref"] : nil);
    if (ref) f[@"ref"] = ref;
    if (!same && _fading) { _fading = NO; [self restoreLoopVolumes]; }
    _fade = f;
}
- (void)cancelFade {
    if (_fading) [self restoreLoopVolumes];
    _fading = NO;
    _fade = nil;
}
- (NSDictionary *)fadeState {
    [self pump];
    id f = _fade ? (id)@{ @"at": _fade[@"at"], @"fade": _fade[@"fade"] } : (id)[NSNull null];
    return @{ @"fade": f };
}

#pragma mark 박자

- (void)pump {
    if (_running) [self advance];
    // 할 일이 1초 넘게 없으면 쉰다. 시계가 서 있을 때도 살핀다(멈춘 채 그만둔 뒤에도 오디오를 내려놓도록).
    if ([self busy] || (!_running && !_sessionOn)) { _idleSince = -1; return; }
    double now = DSNow();
    if (_idleSince < 0) _idleSince = now;
    else if (now - _idleSince >= 1.0) [self settle];
}
// 엔진 시계에 맞춰 예약된 일을 한다
- (void)advance {
    double c = [self clock];
    // 읽어 주기: 문장이 끝나면 쉼만큼 기다렸다가 다음 문장을 맡긴다
    if (_ttsItems) {
        // 기기가 읽기를 시작하지 않거나 끝났다는 알림이 오지 않으면 그 문장은 넘어간다(안내가 영영 멈춰 있지 않게).
        // 시작조차 못 한 문장은 읽는 데 걸렸을 만큼만 기다려서, 소리가 안 나더라도 자막의 박자는 지킨다.
        if (_speaking && (c > _uttDeadline || (!_uttStarted && c > _uttStartBy))) {
            [self replaceSynth];
            [self utteranceEnded:YES];
        }
        if (!_speaking && _ttsDue && c >= _ttsDue.doubleValue) {
            double due = _ttsDue.doubleValue;
            _ttsDue = nil;
            if (_ttsNext >= (NSInteger)_ttsItems.count) [self ttsEndedAt:due];
            else { _ttsIndex = _ttsNext; [self speakCurrent]; }
        }
    }
    // 곧 울릴 소리를 재생기에 넘긴다. 0.3초 앞서 넘기고 정확한 때는 재생기의 예약 기능에 맡긴다.
    if (_fx.count) {
        NSArray *due = [_fx filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(id it, NSDictionary *b) { return DSNum(it[@"at"], 0) - c <= 0.3; }]];
        for (NSDictionary *it in due) { [_fx removeObjectIdenticalTo:it]; [self startFx:it clock:c]; }
    }
    if (_fxLive.count) {
        for (NSMutableDictionary *e in [_fxLive copy]) {
            AVAudioPlayer *p = e[@"p"];
            if (c > DSNum(e[@"end"], 0) && !p.isPlaying) [_fxLive removeObjectIdenticalTo:e];
        }
    }
    NSDictionary *f = _fade;
    if (f) {
        double at = DSNum(f[@"at"], 0), fade = DSNum(f[@"fade"], 1);
        if (!_fading && c >= at) { _fading = YES; [self applyFade:c]; }
        if (c >= at + fade) {
            _fade = nil;
            _fading = NO;
            for (NSString *sid in _loops.allKeys) [self stopLoop:sid fade:0.05];
            NSNumber *ref = [f[@"ref"] isKindOfClass:[NSNumber class]] ? f[@"ref"] : nil;
            [self markEnd:(ref ? ref.doubleValue : at + fade) completed:(ref != nil)];
            [self endSession];
        }
    }
}

#pragma mark 쉬기

- (BOOL)busy {
    if (_active || _loops.count || _dying.count || _fx.count || _fade || _ttsItems) return YES;
    for (NSDictionary *e in _fxLive) if (((AVAudioPlayer *)e[@"p"]).isPlaying) return YES;
    return NO;
}
// 재생 중인 것도, 예약도 없으면 시계를 세우고 오디오를 내려놓는다(다른 앱의 소리가 돌아올 수 있게).
- (void)settle {
    if ([self busy]) return;
    if (!_running && !_sessionOn) return;
    for (NSDictionary *e in _fxLive) [(AVAudioPlayer *)e[@"p"] stop];
    [_fxLive removeAllObjects];
    [_keep stop];
    [self setRunning:NO];
    _idleSince = -1;
    [self deactivate];
    [self send:@"engine" data:@{ @"type": @"settled" }];
}
- (void)pauseAll {
    [self setRunning:NO];
    for (NSDictionary *l in _loops.allValues) for (AVAudioPlayer *p in l[@"players"]) [p pause];
    for (AVAudioPlayer *p in _dying) [p stop];
    for (NSMutableDictionary *e in _fxLive) { AVAudioPlayer *p = e[@"p"]; if (p.isPlaying) { [p pause]; e[@"paused"] = @YES; } }
    [_keep pause];
    if (_speaking && !_synth.isPaused) {
        _uttTainted = YES;   // 중간에 멈춘 문장은 읽는 시간을 재는 데 쓰지 않는다
        // 막 맡겨서 아직 소리가 나기 전이면 멈춰지지 않는다. 그럴 때는 거두어 두고, 이을 때 그 문장을 처음부터 읽는다.
        if (![_synth pauseSpeakingAtBoundary:AVSpeechBoundaryImmediate]) { [self dropSynth]; _speaking = YES; }
    }
}
- (void)resumeAll {
    [self activate];
    [self setRunning:YES];
    _idleSince = -1;
    double c = [self clock];
    for (NSDictionary *l in _loops.allValues) for (AVAudioPlayer *p in l[@"players"]) {
        if (!p.isPlaying) [p play];
        if (!_fading) [p setVolume:[self loopVol:DSNum(l[@"vol"], 1)] fadeDuration:0.4];
    }
    if (_fading && _fade) [self applyFade:c];
    for (NSMutableDictionary *e in _fxLive) if (DSBool(e[@"paused"])) { [(AVAudioPlayer *)e[@"p"] play]; [e removeObjectForKey:@"paused"]; }
    [self keepAlive];
    if (_speaking) {
        // 멈췄던 문장을 잇는다. 이어지지 않으면 그 문장을 처음부터 다시 읽는다. 잘 읽고 있는 문장은 건드리지 않는다.
        AVSpeechSynthesizer *s = _synth;
        if (s && s.isPaused) { if (![s continueSpeaking]) { [self replaceSynth]; [self speakCurrent]; } }
        else if (!s || !s.isSpeaking) { [self replaceSynth]; [self speakCurrent]; }
    }
}
// 화면이 "이제 쉬어도 된다"고 알릴 때. 울리는 중인 종이나 읽는 중인 말이 있으면 그대로 두고, 아무것도 없을 때만 쉰다.
- (void)suspend { [self settle]; }
- (void)resume { [self resumeAll]; }
// 시계가 흐르는 동안에는 소리 없는 구간에도 앱이 살아 있어야 다음 종과 다음 문장을 제때 낼 수 있다. 무음을 되풀이해 틀어 둔다.
- (void)keepAlive {
    if (!_keep) {
        NSString *path = [[self dir] stringByAppendingPathComponent:@"_quiet.wav"];
        if (![[NSFileManager defaultManager] fileExistsAtPath:path]) {
            uint32_t sr = 8000, n = sr * 2, dataLen = n * 2, v;
            uint16_t s;
            NSMutableData *d = [NSMutableData dataWithLength:44 + dataLen];
            uint8_t *b = d.mutableBytes;
            memcpy(b, "RIFF", 4); v = 36 + dataLen; memcpy(b + 4, &v, 4); memcpy(b + 8, "WAVEfmt ", 8);
            v = 16; memcpy(b + 16, &v, 4); s = 1; memcpy(b + 20, &s, 2); memcpy(b + 22, &s, 2);
            memcpy(b + 24, &sr, 4); v = sr * 2; memcpy(b + 28, &v, 4); s = 2; memcpy(b + 32, &s, 2); s = 16; memcpy(b + 34, &s, 2);
            memcpy(b + 36, "data", 4); memcpy(b + 40, &dataLen, 4);
            [[NSFileManager defaultManager] createDirectoryAtPath:[self dir] withIntermediateDirectories:YES attributes:nil error:nil];
            [d writeToFile:path atomically:YES];
        }
        _keep = [[AVAudioPlayer alloc] initWithContentsOfURL:[NSURL fileURLWithPath:path] error:nil];
        _keep.numberOfLoops = -1;
    }
    if (!_keep.isPlaying) [_keep play];
}

#pragma mark 읽어 주기

- (NSArray<AVSpeechSynthesisVoice *> *)voicesForLang:(NSString *)langTag {
    NSString *want = [[(langTag.length ? langTag : @"ko-KR") componentsSeparatedByString:@"-"] firstObject].lowercaseString;
    NSMutableArray *list = [NSMutableArray array];
    for (AVSpeechSynthesisVoice *v in [AVSpeechSynthesisVoice speechVoices]) if ([v.language.lowercaseString hasPrefix:want]) [list addObject:v];
    [list sortUsingComparator:^NSComparisonResult(AVSpeechSynthesisVoice *a, AVSpeechSynthesisVoice *b) {
        if (a.quality != b.quality) return a.quality > b.quality ? NSOrderedAscending : NSOrderedDescending;
        return [a.name compare:b.name];
    }];
    return list;
}
- (NSArray *)voices:(NSString *)langTag {
    NSMutableArray *out = [NSMutableArray array];
    for (AVSpeechSynthesisVoice *v in [self voicesForLang:langTag]) {
        NSInteger q = (NSInteger)v.quality;   // 1 기본, 2 고품질, 3 최고 품질
        NSString *label = q >= 3 ? [v.name stringByAppendingString:@" (최고 품질)"] : (q == 2 ? [v.name stringByAppendingString:@" (고품질)"] : v.name);
        [out addObject:@{ @"id": v.identifier ?: @"", @"name": label ?: @"", @"lang": v.language ?: @"ko-KR" }];
    }
    return out;
}
- (AVSpeechSynthesisVoice *)voiceFor:(NSString *)vid lang:(NSString *)langTag {
    NSString *tag = langTag.length ? langTag : @"ko-KR";
    NSString *want = [[tag componentsSeparatedByString:@"-"] firstObject].lowercaseString;
    AVSpeechSynthesisVoice *v = vid.length ? [AVSpeechSynthesisVoice voiceWithIdentifier:vid] : nil;
    if (v && ![v.language.lowercaseString hasPrefix:want]) v = nil;   // 다른 언어 목소리는 쓰지 않는다
    if (!v) v = [self voicesForLang:tag].firstObject;
    if (!v) v = [AVSpeechSynthesisVoice voiceWithLanguage:tag];
    if (v && ![v.language.lowercaseString hasPrefix:want]) v = nil;
    return v;
}
- (AVSpeechSynthesizer *)newSynth {
    AVSpeechSynthesizer *s = [[AVSpeechSynthesizer alloc] init];
    s.delegate = self;
    s.usesApplicationAudioSession = YES;
    return s;
}
// 읽던 것을 끊는다. 끊긴 쪽에서 뒤늦게 오는 알림은 받지 않는다(받는 쪽이 지금의 _synth인지 확인한다).
- (void)dropSynth {
    AVSpeechSynthesizer *s = _synth;
    _synth = nil;
    _speaking = NO;
    s.delegate = nil;
    if (s.isSpeaking || s.isPaused) [s stopSpeakingAtBoundary:AVSpeechBoundaryImmediate];
}
- (void)replaceSynth { [self dropSynth]; _synth = [self newSynth]; }
// a: {items:[{t, p}], start, lead, rate, pitch, volume, voice, end:{bell, vol, fadeAt, fade}}
// 문장 목록을 통째로 받아 두고 이쪽 박자로 한 문장씩 읽으므로, 화면이 꺼져도 끝까지 간다.
// 다 읽으면 end의 계획(종 → 배경음 줄이기 → 마침)을 스스로 잇는다.
- (NSDictionary *)ttsPlay:(NSDictionary *)a {
    NSArray *items = DSArr(a[@"items"]);
    NSInteger start = (NSInteger)DSNum(a[@"start"], 0);
    if (start < 0 || start >= (NSInteger)items.count) return @{ @"ok": @NO, @"reason": @"empty" };
    AVSpeechSynthesisVoice *voice = [self voiceFor:DSStr(a[@"voice"]) lang:DSStr(a[@"lang"])];
    if (!voice) return @{ @"ok": @NO, @"reason": @"no-voice" };
    [self replaceSynth];
    _ttsItems = items;
    _ttsVoice = voice;
    // 화면 쪽 빠르기 1.0을 기기의 기본 빠르기에 맞춘다. 기기의 빠르기 값은 조금만 바꿔도 크게 달라져서 완만하게 옮긴다.
    _ttsRate = (float)DSClamp(AVSpeechUtteranceDefaultSpeechRate + (DSNum(a[@"rate"], 1) - 1) * 0.3, AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceMaximumSpeechRate);
    _ttsPitch = (float)DSClamp(DSNum(a[@"pitch"], 1), 0.5, 2);
    _ttsVolume = (float)DSClamp(DSNum(a[@"volume"], 1), 0, 1);
    _ttsEndPlan = DSDict(a[@"end"]);
    _ttsEndAt = nil;
    _ttsIndex = start;
    _ttsNext = start;
    if (!_running && !_paused) [self resumeAll];
    _ttsDue = @([self clock] + DSClamp(DSNum(a[@"lead"], 0), 0, 60));
    return @{ @"ok": @YES };
}
- (void)ttsStop {
    [self dropSynth];
    _ttsItems = nil;
    _ttsDue = nil;
    _ttsEndPlan = nil;
}
- (void)ttsSetEnd:(NSDictionary *)end { if (_ttsItems) _ttsEndPlan = end; }
- (void)speakCurrent {
    NSString *text = DSStr(DSDict(_ttsItems[_ttsIndex])[@"t"]) ?: @"";
    double c = [self clock];
    _speaking = YES;
    _uttTainted = NO;
    _uttStarted = NO;
    _uttClock = c;
    _uttStartBy = c + MAX(4.0, text.length * 0.2);
    _uttDeadline = c + 15 + text.length * 0.7;
    [self send:@"tts" data:@{ @"type": @"start", @"i": @(_ttsIndex) }];
    if ([text stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].length == 0) { [self utteranceEnded:YES]; return; }
    AVSpeechUtterance *u = [AVSpeechUtterance speechUtteranceWithString:text];
    u.voice = _ttsVoice;
    u.rate = _ttsRate;
    u.pitchMultiplier = _ttsPitch;
    u.volume = _ttsVolume;
    [_synth speakUtterance:u];
}
// 한 문장이 끝났다: 화면에 알리고, 그 문장 뒤의 쉼만큼 지난 때를 다음 문장의 시작으로 잡는다
- (void)utteranceEnded:(BOOL)estimated {
    if (!_ttsItems) return;
    _speaking = NO;
    NSInteger i = _ttsIndex;
    double c = [self clock];
    NSMutableDictionary *d = [@{ @"type": @"done", @"i": @(i) } mutableCopy];
    if (estimated || _uttTainted) d[@"est"] = @YES; else d[@"ms"] = @((c - _uttClock) * 1000.0);
    [self send:@"tts" data:d];
    double p = DSClamp(DSNum(DSDict(_ttsItems[i])[@"p"], 0) / 1000.0, 0, 900);
    _ttsNext = i + 1;
    _ttsDue = @(c + p);
}
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didStartSpeechUtterance:(AVSpeechUtterance *)u {
    DSMain(^{ if (s == self->_synth && self->_speaking) { self->_uttStarted = YES; self->_uttClock = [self clock]; } });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didFinishSpeechUtterance:(AVSpeechUtterance *)u {
    DSMain(^{ if (s == self->_synth && self->_speaking) [self utteranceEnded:NO]; });
}
- (void)speechSynthesizer:(AVSpeechSynthesizer *)s didCancelSpeechUtterance:(AVSpeechUtterance *)u {
    DSMain(^{ if (s == self->_synth && self->_speaking) [self utteranceEnded:YES]; });
}
// 마지막 문장과 그 뒤의 쉼까지 지났다(at = 그 엔진 시각)
- (void)ttsEndedAt:(double)at {
    double wall = DSWallMs() - MAX(0, [self clock] - at) * 1000.0;
    NSDictionary *e = _ttsEndPlan;
    _ttsEndPlan = nil;
    _ttsItems = nil;
    _ttsDue = nil;
    _ttsEndAt = _active ? @(at) : nil;
    _ttsEndWall = wall;
    [self dropSynth];
    [self markEnd:at completed:YES];
    if (e) {
        // 끝 종은 화면이 보낸 예약이 아니라 이쪽이 정한 것이므로 '지난 종 버리기'를 거치지 않는다
        NSString *bell = DSStr(e[@"bell"]);
        if (bell.length && [self hasKey:bell]) [_fx addObject:@{ @"key": bell, @"at": @(at), @"vol": @(DSClamp(DSNum(e[@"vol"], 0.5), 0, 1)) }];
        [self setFade:@{ @"at": @(at + MAX(0, DSNum(e[@"fadeAt"], 0))), @"fade": @(DSNum(e[@"fade"], 6)), @"ref": @(at) }];
    }
    [self send:@"tts" data:@{ @"type": @"end", @"at": @(at), @"wall": @(wall) }];
}

#pragma mark 재생 한 번과 잠금 화면

- (BOOL)sessionActive { return _active; }
- (void)sessionStart:(NSDictionary *)a {
    _active = YES;
    _paused = NO;
    _stopped = NO;
    _sid = DSStr(a[@"id"]) ?: @"";
    _title = DSStr(a[@"title"]) ?: @"달숨";
    _sub = DSStr(a[@"sub"]) ?: @"";
    _endRef = nil;
    _ttsEndAt = nil;
    [self resumeAll];
    [self nowPlaying];
}
- (void)sessionUpdate:(NSDictionary *)a {
    if (!_active) return;
    if (DSStr(a[@"title"])) _title = DSStr(a[@"title"]);
    if (DSStr(a[@"sub"])) _sub = DSStr(a[@"sub"]);
    [self nowPlaying];
}
- (void)endSession {
    _active = NO;
    _paused = NO;
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = nil;
}
// 화면이 재생을 마쳤다고 알릴 때. 기록은 화면이 직접 남겼으므로 끝난 때를 따로 적지 않는다.
// 줄어드는 중인 배경음은 끊지 않는다(다 줄어들면 스스로 쉰다).
- (void)sessionStop { _sid = @""; _ttsEndAt = nil; _stopped = NO; [self endSession]; }
- (void)sessionPause { _paused = YES; [self pauseAll]; [self nowPlaying]; }
- (void)sessionResume { _paused = NO; [self resumeAll]; [self nowPlaying]; }
// 재생이 끝난 때를 적어 둔다. 화면이 멈춰 있거나 앱이 꺼져도 다음에 켤 때 기록을 남길 수 있게 하는 자료다.
- (void)markEnd:(double)endRef completed:(BOOL)completed {
    if (_sid.length == 0 || _endRef) return;
    _endRef = @(endRef);
    _endedWall = DSWallMs() - MAX(0, [self clock] - endRef) * 1000.0;
    [[NSUserDefaults standardUserDefaults] setObject:@{ @"id": _sid, @"endRef": _endRef, @"endedWall": @(_endedWall), @"completed": @(completed) } forKey:@"dalsum.last"];
}
- (NSDictionary *)last { return DSDict([[NSUserDefaults standardUserDefaults] objectForKey:@"dalsum.last"]) ?: @{}; }
// 앱이 다시 앞에 올 때 화면에 알려 줄 지금 상태
- (NSDictionary *)snapshot {
    id tts = [NSNull null];
    if (_ttsItems || _ttsEndAt) tts = @{ @"i": @(_ttsItems ? _ttsIndex : -1), @"endAt": _ttsEndAt ?: (id)[NSNull null], @"wall": _ttsEndAt ? (id)@(_ttsEndWall) : (id)[NSNull null] };
    return [self stamp:@{ @"session": @{ @"active": @(_active), @"paused": @(_paused), @"stopped": @(_stopped), @"tts": tts } }];
}
// 화면을 새로 띄워야 할 때(화면 쪽 프로세스가 죽었다 살아난 경우): 새 화면은 하던 재생을 이어받지 못하므로 여기서 끝내고 끝난 때를 적는다
- (void)hardStop {
    double c = [self clock];
    [self dropSynth];
    _ttsItems = nil;
    _ttsDue = nil;
    _ttsEndPlan = nil;
    [self dropFx];
    [_fxSeen removeAllObjects];
    _fade = nil;
    _fading = NO;
    for (NSString *sid in _loops.allKeys) [self stopLoop:sid fade:0.3];
    if (_active) { [self markEnd:c completed:NO]; _stopped = YES; }
    [self endSession];
}
- (void)nowPlaying {
    if (!_active) { [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = nil; return; }
    NSMutableDictionary *info = [NSMutableDictionary dictionary];
    info[MPMediaItemPropertyTitle] = _title ?: @"달숨";
    info[MPMediaItemPropertyArtist] = _sub ?: @"";
    info[MPMediaItemPropertyAlbumTitle] = @"달숨";
    info[MPNowPlayingInfoPropertyPlaybackRate] = @(_paused ? 0.0 : 1.0);
    static MPMediaItemArtwork *art;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
        NSString *path = [[NSBundle mainBundle] pathForResource:@"AppIcon60x60@3x" ofType:@"png"];
        UIImage *img = path ? [UIImage imageWithContentsOfFile:path] : nil;
        if (img) art = [[MPMediaItemArtwork alloc] initWithBoundsSize:img.size requestHandler:^UIImage *(CGSize size) { return img; }];
    });
    if (art) info[MPMediaItemPropertyArtwork] = art;
    [MPNowPlayingInfoCenter defaultCenter].nowPlayingInfo = info;
}
- (void)setupRemote {
    MPRemoteCommandCenter *c = [MPRemoteCommandCenter sharedCommandCenter];
    __weak DSAudio *weak = self;
    [c.playCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) { return [weak remote:@"play"]; }];
    [c.pauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) { return [weak remote:@"pause"]; }];
    [c.togglePlayPauseCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) { return [weak remote:@"toggle"]; }];
    [c.stopCommand addTargetWithHandler:^MPRemoteCommandHandlerStatus(MPRemoteCommandEvent *e) { return [weak remote:@"stop"]; }];
    c.nextTrackCommand.enabled = NO;
    c.previousTrackCommand.enabled = NO;
    c.skipForwardCommand.enabled = NO;
    c.skipBackwardCommand.enabled = NO;
    c.changePlaybackPositionCommand.enabled = NO;
}
// 잠금 화면·이어폰 버튼. 화면 쪽 코드가 멈춰 있을 수 있으므로 여기서 바로 처리하고, 화면에는 결과만 알린다.
- (MPRemoteCommandHandlerStatus)remote:(NSString *)action {
    if (![NSThread isMainThread]) {
        __block MPRemoteCommandHandlerStatus r = MPRemoteCommandHandlerStatusCommandFailed;
        dispatch_sync(dispatch_get_main_queue(), ^{ r = [self remote:action]; });
        return r;
    }
    if (!_active) return MPRemoteCommandHandlerStatusNoActionableNowPlayingItem;
    if ([action isEqualToString:@"toggle"]) action = _paused ? @"play" : @"pause";
    if ([action isEqualToString:@"pause"]) { if (!_paused) [self sessionPause]; }
    else if ([action isEqualToString:@"play"]) { if (_paused || !_running) [self sessionResume]; }
    else {
        double c = [self clock];
        [self dropSynth];
        _ttsItems = nil;
        _ttsDue = nil;
        _ttsEndPlan = nil;
        [self dropFx];
        if (_fading) [self restoreLoopVolumes];
        _fade = nil;
        _fading = NO;
        for (NSString *sid in _loops.allKeys) [self stopLoop:sid fade:0.4];
        [self markEnd:c completed:NO];
        _stopped = YES;
        [self endSession];
        [self setRunning:NO];   // 시계는 바로 세운다. 줄어드는 소리가 다 꺼지면 박자가 오디오를 내려놓는다.
    }
    [self send:@"remote" data:@{ @"action": action, @"done": @YES }];
    return MPRemoteCommandHandlerStatusSuccess;
}
// 전화·알람처럼 다른 소리가 끼어들 때
- (void)onInterruption:(NSNotification *)n {
    NSDictionary *info = n.userInfo;
    DSMain(^{
        NSUInteger type = [info[AVAudioSessionInterruptionTypeKey] unsignedIntegerValue];
        if (type == AVAudioSessionInterruptionTypeBegan) {
            self->_sessionOn = NO;
            if (!self->_running) return;
            self->_interrupted = YES;
            if (self->_active) { [self sessionPause]; [self send:@"remote" data:@{ @"action": @"pause", @"done": @YES }]; }
            else [self pauseAll];
        } else {
            NSUInteger opt = [info[AVAudioSessionInterruptionOptionKey] unsignedIntegerValue];
            BOOL again = self->_interrupted && (opt & AVAudioSessionInterruptionOptionShouldResume);
            self->_interrupted = NO;
            if (again && self->_active && self->_paused) { [self sessionResume]; [self send:@"remote" data:@{ @"action": @"play", @"done": @YES }]; }
            else if (!self->_active) [self settle];
        }
    });
}
// 이어폰이 빠지면 멈춘다(소리가 스피커로 새어 나가지 않게)
- (void)onRouteChange:(NSNotification *)n {
    NSUInteger reason = [n.userInfo[AVAudioSessionRouteChangeReasonKey] unsignedIntegerValue];
    if (reason != AVAudioSessionRouteChangeReasonOldDeviceUnavailable) return;
    DSMain(^{
        if (self->_active && !self->_paused) { [self sessionPause]; [self send:@"remote" data:@{ @"action": @"pause", @"done": @YES }]; }
    });
}
- (void)onMediaReset:(NSNotification *)n { DSMain(^{ self->_configured = NO; self->_sessionOn = NO; }); }
@end

#pragma mark - 알림

@interface DSReminders : NSObject <UNUserNotificationCenterDelegate>
@property (nonatomic, weak) DSAudio *audio;
- (void)set:(NSArray *)list;
- (void)status:(void (^)(BOOL granted))done;
- (void)request:(void (^)(BOOL granted))done;
@end

@implementation DSReminders {
    NSInteger _gen;
}
- (instancetype)init {
    if ((self = [super init])) [UNUserNotificationCenter currentNotificationCenter].delegate = self;
    return self;
}
- (void)status:(void (^)(BOOL))done {
    [[UNUserNotificationCenter currentNotificationCenter] getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *s) {
        UNAuthorizationStatus a = s.authorizationStatus;
        BOOL ok = a == UNAuthorizationStatusAuthorized || a == UNAuthorizationStatusProvisional || a == UNAuthorizationStatusEphemeral;
        dispatch_async(dispatch_get_main_queue(), ^{ done(ok); });
    }];
}
- (void)request:(void (^)(BOOL))done {
    UNAuthorizationOptions opts = UNAuthorizationOptionAlert | UNAuthorizationOptionSound;
    [[UNUserNotificationCenter currentNotificationCenter] requestAuthorizationWithOptions:opts completionHandler:^(BOOL granted, NSError *error) {
        dispatch_async(dispatch_get_main_queue(), ^{ done(granted); });
    }];
}
// list: [{id, label, body, hour, minute, days[7](일요일부터, 0/1), enabled}]
// 걸려 있는 알림을 이 목록과 똑같이 맞춘다. 알림마다 이름이 정해져 있어 같은 목록을 여러 번 받아도 겹치지 않는다.
- (void)set:(NSArray *)list {
    UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
    NSInteger my = ++_gen;
    [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest *> *pending) {
        dispatch_async(dispatch_get_main_queue(), ^{
            if (my != self->_gen) return;   // 그사이 더 새로운 목록이 왔다
            NSMutableDictionary<NSString *, UNNotificationRequest *> *want = [NSMutableDictionary dictionary];
            for (id raw in list) {
                NSDictionary *it = DSDict(raw);
                NSString *rid = DSStr(it[@"id"]);
                if (!rid.length || !DSBool(it[@"enabled"])) continue;
                NSInteger hour = (NSInteger)DSNum(it[@"hour"], -1), minute = (NSInteger)DSNum(it[@"minute"], -1);
                if (hour < 0 || hour > 23 || minute < 0 || minute > 59) continue;
                NSArray *days = DSArr(it[@"days"]);
                NSMutableArray<NSNumber *> *on = [NSMutableArray array];
                for (NSInteger i = 0; i < 7 && i < (NSInteger)days.count; i++) if (DSBool(days[i])) [on addObject:@(i + 1)];   // 1 = 일요일
                if (on.count == 0) continue;
                UNMutableNotificationContent *content = [[UNMutableNotificationContent alloc] init];
                content.title = DSStr(it[@"label"]) ?: @"달숨";
                content.body = DSStr(it[@"body"]) ?: @"";
                content.sound = [UNNotificationSound defaultSound];
                // 매일이면 하나로, 아니면 요일마다 하나씩 건다
                NSArray<NSNumber *> *slots = on.count == 7 ? @[ @0 ] : on;
                for (NSNumber *weekday in slots) {
                    if (want.count >= 60) break;   // iOS는 앱 하나에 예약 알림을 64개까지만 둔다
                    NSDateComponents *when = [[NSDateComponents alloc] init];
                    when.hour = hour;
                    when.minute = minute;
                    if (weekday.integerValue > 0) when.weekday = weekday.integerValue;
                    NSString *name = [NSString stringWithFormat:@"dalsum.%@.%@", rid, weekday];
                    UNCalendarNotificationTrigger *trigger = [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:when repeats:YES];
                    want[name] = [UNNotificationRequest requestWithIdentifier:name content:content trigger:trigger];
                }
            }
            NSMutableArray<NSString *> *stale = [NSMutableArray array];
            for (UNNotificationRequest *r in pending) if ([r.identifier hasPrefix:@"dalsum."] && !want[r.identifier]) [stale addObject:r.identifier];
            if (stale.count) [center removePendingNotificationRequestsWithIdentifiers:stale];
            for (UNNotificationRequest *r in want.allValues) [center addNotificationRequest:r withCompletionHandler:nil];
        });
    }];
}
// 앱을 보고 있을 때 온 알림: 명상 중이면 띄우지 않는다
- (void)userNotificationCenter:(UNUserNotificationCenter *)center willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions))completionHandler {
    DSMain(^{
        BOOL quiet = self.audio.sessionActive;
        completionHandler(quiet ? UNNotificationPresentationOptionNone
                                : (UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound));
    });
}
- (void)userNotificationCenter:(UNUserNotificationCenter *)center didReceiveNotificationResponse:(UNNotificationResponse *)response
         withCompletionHandler:(void (^)(void))completionHandler {
    completionHandler();
}
@end

#pragma mark - 화면

// 이 화면 하나가 앱이 켜져 있는 내내 살아 있다(웹 화면과 서로 붙들고 있어도 문제가 없다).
@interface DSViewController : UIViewController <WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate>
@end

@implementation DSViewController {
    WKWebView *_web;
    WKUserContentController *_scripts;
    DSSchemeHandler *_files;
    DSAudio *_audio;
    DSReminders *_reminders;
    NSString *_state;          // 화면이 맡긴 저장 내용(JSON 글자열)
    dispatch_queue_t _io;
    BOOL _needsReload, _lightBars;
}

- (void)viewDidLoad {
    [super viewDidLoad];
    UIColor *bg = DSColor(@"#0D0C11");
    self.view.backgroundColor = bg;
    _lightBars = YES;
    _io = dispatch_queue_create("app.dalsum.state", DISPATCH_QUEUE_SERIAL);
    _state = [NSString stringWithContentsOfFile:[self statePath] encoding:NSUTF8StringEncoding error:nil] ?: @"";

    _audio = [[DSAudio alloc] init];
    __weak DSViewController *weak = self;
    _audio.emit = ^(NSString *ev, NSDictionary *data) { [weak emit:ev data:data]; };
    _reminders = [[DSReminders alloc] init];
    _reminders.audio = _audio;

    WKWebViewConfiguration *cfg = [[WKWebViewConfiguration alloc] init];
    _files = [[DSSchemeHandler alloc] init];
    [cfg setURLSchemeHandler:_files forURLScheme:@"dalsum"];
    cfg.allowsInlineMediaPlayback = YES;
    cfg.mediaTypesRequiringUserActionForPlayback = WKAudiovisualMediaTypeNone;
    _scripts = cfg.userContentController;
    [_scripts addScriptMessageHandler:self name:@"dalsum"];

    _web = [[WKWebView alloc] initWithFrame:self.view.bounds configuration:cfg];
    _web.autoresizingMask = UIViewAutoresizingFlexibleWidth | UIViewAutoresizingFlexibleHeight;
    _web.navigationDelegate = self;
    _web.UIDelegate = self;
    _web.opaque = NO;
    _web.backgroundColor = bg;
    _web.underPageBackgroundColor = bg;
    _web.allowsLinkPreview = NO;
    _web.allowsBackForwardNavigationGestures = NO;
    UIScrollView *sv = _web.scrollView;
    sv.backgroundColor = bg;
    sv.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;   // 화면 끝까지 쓰고, 안전 영역은 CSS가 맞춘다
    sv.bounces = NO;
    sv.showsVerticalScrollIndicator = NO;
    sv.showsHorizontalScrollIndicator = NO;
    // Mac의 Safari '개발자용' 메뉴로 들여다볼 수 있게 한다(개인용 앱). iOS 16.4부터 있는 기능이라 있는지 물어보고 쓴다.
    if ([_web respondsToSelector:@selector(setInspectable:)]) [_web setInspectable:YES];
    [self.view addSubview:_web];

    NSNotificationCenter *nc = [NSNotificationCenter defaultCenter];
    [nc addObserver:self selector:@selector(appBecameActive) name:UIApplicationDidBecomeActiveNotification object:nil];
    [nc addObserver:self selector:@selector(keyboardHidden) name:UIKeyboardDidHideNotification object:nil];
    [self loadApp];
}
- (UIStatusBarStyle)preferredStatusBarStyle { return _lightBars ? UIStatusBarStyleLightContent : UIStatusBarStyleDarkContent; }
- (UIInterfaceOrientationMask)supportedInterfaceOrientations { return UIInterfaceOrientationMaskPortrait; }
- (void)traitCollectionDidChange:(UITraitCollection *)previous {
    [super traitCollectionDidChange:previous];
    if ([self.traitCollection hasDifferentColorAppearanceComparedToTraitCollection:previous])
        [self emit:@"systemTheme" data:@{ @"dark": @(self.traitCollection.userInterfaceStyle == UIUserInterfaceStyleDark) }];
}

#pragma mark 웹 화면 띄우기

// 저장해 둔 내용을 화면 코드보다 먼저 넣어 준다(첫 화면이 기다리지 않고 바로 뜬다)
- (void)loadApp {
    [_scripts removeAllUserScripts];
    NSString *src = [NSString stringWithFormat:@"window.__NATIVE_STATE__=%@;", DSJSString(_state)];
    [_scripts addUserScript:[[WKUserScript alloc] initWithSource:src injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    [_web loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:DSHome]]];
}
// 웹 화면 쪽 프로세스가 죽었을 때: 새 화면은 하던 재생을 이어받지 못하므로 재생을 끝내고 다시 띄운다.
// 끝난 때는 기기 쪽에 적혀 있어, 새 화면이 켜지면서 기록을 마저 남긴다.
- (void)restartWeb {
    [_audio hardStop];
    [self loadApp];
}
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView {
    // 앱이 뒤에 있는 동안이면 소리는 기기 쪽이 끝까지 내고, 화면은 다시 앞에 올 때 띄운다
    if ([UIApplication sharedApplication].applicationState == UIApplicationStateActive) [self restartWeb];
    else _needsReload = YES;
}
- (void)appBecameActive {
    if (_needsReload) { _needsReload = NO; [self restartWeb]; return; }
    [self emit:@"resume" data:[_audio snapshot]];
}
// 글자판이 내려간 뒤 화면이 밀려 올라간 채 남는 경우를 바로잡는다
- (void)keyboardHidden {
    UIScrollView *sv = _web.scrollView;
    if (sv.contentOffset.y != 0 && sv.contentSize.height <= sv.bounds.size.height + 1) [sv setContentOffset:CGPointZero animated:YES];
}
// 풍경과 달이 폰의 기울임을 따라 움직이도록, 화면이 기울기 값을 청하면 묻는 창 없이 허락한다(web/src/fx/motion.js).
// 값은 화면을 그리는 데만 쓰이고, 저장하거나 어디로 보내지 않는다(이 앱에는 인터넷 연결이 없다).
- (void)webView:(WKWebView *)webView requestDeviceOrientationAndMotionPermissionForOrigin:(WKSecurityOrigin *)origin initiatedByFrame:(WKFrameInfo *)frame decisionHandler:(void (^)(WKPermissionDecision))decisionHandler {
    decisionHandler([origin.protocol isEqualToString:@"dalsum"] ? WKPermissionDecisionGrant : WKPermissionDecisionDeny);
}
- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
    NSURL *url = action.request.URL;
    NSString *scheme = url.scheme.lowercaseString;
    // 앱 안의 화면만 연다. 사람이 누른 전화 걸기 링크는 전화 앱에, 바깥 https 주소(결제 페이지 등)는 사파리에 넘긴다. 그 밖의 주소는 열지 않는다.
    if ([scheme isEqualToString:@"dalsum"] && [url.host isEqualToString:@"app"]) { decisionHandler(WKNavigationActionPolicyAllow); return; }
    if (([scheme isEqualToString:@"tel"] || [scheme isEqualToString:@"https"]) && action.navigationType == WKNavigationTypeLinkActivated)
        [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
    decisionHandler(WKNavigationActionPolicyCancel);
}

#pragma mark 화면과 주고받기

- (void)run:(NSString *)js { [_web evaluateJavaScript:js completionHandler:nil]; }
- (void)emit:(NSString *)ev data:(NSDictionary *)data {
    [self run:[NSString stringWithFormat:@"window.__dalsum&&window.__dalsum.emit(%@,%@)", DSJSString(ev), DSJSON(data ?: @{})]];
}
- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    // 앱 자신의 화면에서 온 요청만 받는다
    WKFrameInfo *frame = message.frameInfo;
    BOOL own = [frame.securityOrigin.protocol isEqualToString:@"dalsum"] || [message.webView.URL.scheme isEqualToString:@"dalsum"];
    if (!frame.isMainFrame || !own) return;
    NSDictionary *body = DSDict(message.body);
    NSString *method = DSStr(body[@"method"]);
    if (!method) return;
    id cb = body[@"cb"];
    __weak DSViewController *weak = self;
    [self handle:method args:DSDict(body[@"args"]) ?: @{} reply:^(NSDictionary *result) {
        if (!cb || cb == [NSNull null]) return;
        DSMain(^{ [weak run:[NSString stringWithFormat:@"window.__dalsum&&window.__dalsum.resolve(%@,%@)", DSJSValue(cb), DSJSON(result ?: @{})]]; });
    }];
}
- (void)handle:(NSString *)m args:(NSDictionary *)a reply:(void (^)(NSDictionary *))reply {
    DSAudio *au = _audio;
    NSDictionary *ok = @{ @"ok": @YES };
    if ([m hasPrefix:@"audio."]) { reply([self audio:[m substringFromIndex:6] args:a]); return; }

    if ([m isEqualToString:@"state.load"]) reply(@{ @"json": _state.length ? (id)_state : (id)[NSNull null] });
    else if ([m isEqualToString:@"state.save"]) { NSString *json = DSStr(a[@"json"]); if (json) [self saveState:json]; reply(@{ @"ok": @(json != nil) }); }

    else if ([m isEqualToString:@"tts.voices"]) reply(@{ @"voices": [au voices:DSStr(a[@"lang"])] });
    else if ([m isEqualToString:@"tts.play"]) reply([au stamp:[au ttsPlay:a]]);
    else if ([m isEqualToString:@"tts.stop"]) { [au ttsStop]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"tts.end"]) { [au ttsSetEnd:DSDict(a[@"end"])]; reply([au stamp:ok]); }

    else if ([m isEqualToString:@"playback.start"]) { [au sessionStart:a]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"playback.update"]) { [au sessionUpdate:a]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"playback.stop"]) { [au sessionStop]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"playback.pause"]) { [au sessionPause]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"playback.resume"]) { [au sessionResume]; reply([au stamp:ok]); }
    else if ([m isEqualToString:@"playback.last"]) reply([au last]);

    else if ([m isEqualToString:@"reminders.set"]) { [_reminders set:DSArr(a[@"list"])]; reply(ok); }
    else if ([m isEqualToString:@"reminders.status"]) [_reminders status:^(BOOL granted) { reply(@{ @"granted": @(granted) }); }];
    else if ([m isEqualToString:@"reminders.request"]) [_reminders request:^(BOOL granted) { reply(@{ @"granted": @(granted) }); }];

    else if ([m isEqualToString:@"haptic"]) { [self haptic:DSStr(a[@"kind"])]; reply(ok); }
    else if ([m isEqualToString:@"keepAwake"]) { [UIApplication sharedApplication].idleTimerDisabled = DSBool(a[@"on"]); reply(ok); }
    else if ([m isEqualToString:@"chrome"]) { [self applyChrome:a]; reply(ok); }
    else if ([m isEqualToString:@"share"]) reply(@{ @"ok": @([self share:a]) });
    else if ([m isEqualToString:@"export"]) reply(@{ @"ok": @([self exportFile:a]) });
    else if ([m isEqualToString:@"openSettings"]) { [self openSettings:DSStr(a[@"what"])]; reply(ok); }
    else if ([m isEqualToString:@"info"]) {
        NSString *version = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
        reply(@{ @"platform": @"ios", @"version": version ?: @"", @"sdk": [UIDevice currentDevice].systemVersion ?: @"" });
    }
    else if ([m isEqualToString:@"exit"]) reply(ok);   // iOS 앱은 스스로 끝내지 않는다
    else reply(@{ @"ok": @NO, @"error": @"unknown" });
}
// 소리 엔진으로 가는 요청. 답에는 늘 엔진 시계와 지금 켜진 소리 목록이 실린다(화면이 제 사본을 거기에 맞춘다).
- (NSDictionary *)audio:(NSString *)m args:(NSDictionary *)a {
    DSAudio *au = _audio;
    NSMutableDictionary *r = [NSMutableDictionary dictionaryWithObject:@YES forKey:@"ok"];
    if ([m isEqualToString:@"put"]) {
        BOOL saved = [au put:DSStr(a[@"key"]) part:(NSInteger)DSNum(a[@"part"], 0) last:DSBool(a[@"last"]) b64:DSStr(a[@"b64"])];
        return @{ @"ok": @(saved) };
    }
    if ([m isEqualToString:@"has"]) r[@"have"] = [au has:DSArr(a[@"keys"])];
    else if ([m isEqualToString:@"mix"]) r[@"missing"] = [au mix:DSArr(a[@"items"]) fade:DSNum(a[@"fade"], 1.2) seq:(NSInteger)DSNum(a[@"seq"], 0)];
    else if ([m isEqualToString:@"stopAll"]) [au stopAll:DSNum(a[@"fade"], 1.2) seq:(NSInteger)DSNum(a[@"seq"], 0)];
    else if ([m isEqualToString:@"amb"]) [au setAmb:DSNum(a[@"vol"], 0.6) sec:DSNum(a[@"sec"], 0.2)];
    else if ([m isEqualToString:@"fx"]) [au fx:DSArr(a[@"items"])];
    else if ([m isEqualToString:@"cancelFx"]) [au cancelFx];
    else if ([m isEqualToString:@"fade"]) [au setFade:a];
    else if ([m isEqualToString:@"cancelFade"]) [au cancelFade];
    else if ([m isEqualToString:@"suspend"]) [au suspend];
    else if ([m isEqualToString:@"resume"]) [au resume];
    else if ([m isEqualToString:@"state"]) [r addEntriesFromDictionary:[au fadeState]];
    else r[@"ok"] = @NO;
    return [au stamp:r];
}

#pragma mark 기기 기능

- (NSString *)statePath {
    NSString *base = NSSearchPathForDirectoriesInDomains(NSApplicationSupportDirectory, NSUserDomainMask, YES).firstObject;
    NSString *dir = [base stringByAppendingPathComponent:@"dalsum"];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    return [dir stringByAppendingPathComponent:@"state.json"];
}
// 기록·일기·설정을 파일 하나에 통째로 적는다. 앱이 뒤로 가는 순간에 온 저장도 끝까지 적히도록 잠깐의 시간을 얻어 둔다.
- (void)saveState:(NSString *)json {
    _state = [json copy];
    NSString *path = [self statePath];
    NSData *data = [json dataUsingEncoding:NSUTF8StringEncoding];
    UIApplication *app = [UIApplication sharedApplication];
    __block UIBackgroundTaskIdentifier task = UIBackgroundTaskInvalid;
    void (^finish)(void) = ^{ if (task != UIBackgroundTaskInvalid) { [app endBackgroundTask:task]; task = UIBackgroundTaskInvalid; } };
    task = [app beginBackgroundTaskWithName:@"dalsum.save" expirationHandler:finish];
    dispatch_async(_io, ^{
        [data writeToFile:path options:NSDataWritingAtomic error:nil];
        dispatch_async(dispatch_get_main_queue(), finish);
    });
}
- (void)haptic:(NSString *)kind {
    if ([kind isEqualToString:@"success"]) [[[UINotificationFeedbackGenerator alloc] init] notificationOccurred:UINotificationFeedbackTypeSuccess];
    else {
        UIImpactFeedbackStyle style = [kind isEqualToString:@"medium"] ? UIImpactFeedbackStyleMedium : UIImpactFeedbackStyleLight;
        [[[UIImpactFeedbackGenerator alloc] initWithStyle:style] impactOccurred];
    }
}
// 화면 색에 맞춰 바깥 여백의 색과 상태 표시줄 글자색을 바꾼다
- (void)applyChrome:(NSDictionary *)a {
    UIColor *bg = DSColor(DSStr(a[@"bg"]));
    if (bg) {
        self.view.backgroundColor = bg;
        _web.backgroundColor = bg;
        _web.scrollView.backgroundColor = bg;
        _web.underPageBackgroundColor = bg;
    }
    _lightBars = DSBool(a[@"dark"]);
    [self setNeedsStatusBarAppearanceUpdate];
}
- (BOOL)share:(NSDictionary *)a {
    NSString *text = DSStr(a[@"text"]), *title = DSStr(a[@"title"]);
    NSString *item = text.length ? text : title;
    if (!item.length || self.presentedViewController) return NO;
    UIActivityViewController *vc = [[UIActivityViewController alloc] initWithActivityItems:@[ item ] applicationActivities:nil];
    vc.popoverPresentationController.sourceView = self.view;
    vc.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(self.view.bounds), CGRectGetMidY(self.view.bounds), 1, 1);
    vc.popoverPresentationController.permittedArrowDirections = 0;
    [self presentViewController:vc animated:YES completion:nil];
    return YES;
}
// 백업 파일 내보내기: 임시 파일로 만든 뒤 '파일' 앱의 저장 창을 띄운다
- (BOOL)exportFile:(NSDictionary *)a {
    NSString *name = [DSStr(a[@"name"]) lastPathComponent], *text = DSStr(a[@"text"]);
    if (!name.length || !text || self.presentedViewController) return NO;
    NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:@"dalsum-export"];
    [[NSFileManager defaultManager] createDirectoryAtPath:dir withIntermediateDirectories:YES attributes:nil error:nil];
    NSURL *url = [NSURL fileURLWithPath:[dir stringByAppendingPathComponent:name]];
    if (![[text dataUsingEncoding:NSUTF8StringEncoding] writeToURL:url atomically:YES]) return NO;
    UIDocumentPickerViewController *picker = [[UIDocumentPickerViewController alloc] initForExportingURLs:@[ url ] asCopy:YES];
    [self presentViewController:picker animated:YES completion:nil];
    return YES;
}
// 설정 앱에서 이 앱의 칸을 연다(알림 허용은 그 안의 '알림'에서 바꾼다)
- (void)openSettings:(NSString *)what {
    NSURL *url = [NSURL URLWithString:UIApplicationOpenSettingsURLString];
    if (url) [[UIApplication sharedApplication] openURL:url options:@{} completionHandler:nil];
}
@end

#pragma mark - 앱

@interface DSAppDelegate : UIResponder <UIApplicationDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation DSAppDelegate
- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions {
    self.window = [[UIWindow alloc] initWithFrame:[UIScreen mainScreen].bounds];
    self.window.rootViewController = [[DSViewController alloc] init];
    [self.window makeKeyAndVisible];
    return YES;
}
@end

int main(int argc, char *argv[]) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass([DSAppDelegate class])); }
}
