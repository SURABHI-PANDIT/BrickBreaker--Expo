import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, StatusBar, Animated, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import AsyncStorage from '@react-native-async-storage/async-storage';

// --- Tunable game constants ---
const PADDLE_WIDTH = 90;
const PADDLE_HEIGHT = 16;
const PADDLE_BOTTOM = 16;
const MOVE_STEP = 24;

const BALL_SIZE = 16;
const BALL_SPEED = 4;

const BRICK_ROWS = 4;
const BRICK_COLS = 6;
const BRICK_HEIGHT = 20;
const BRICK_GAP = 6;
const BRICK_TOP_OFFSET = 16;

// Each row gets its own gradient pair instead of a flat color
const BRICK_GRADIENTS = [
  ['#FF6B81', '#FF4D6D'],
  ['#FFC168', '#FFA23B'],
  ['#4ECDC4', '#2CA9A0'],
  ['#8B93FF', '#6C7CFF'],
];

const HIGH_SCORE_KEY = '@brickbreaker_high_score';

function createBricks(areaWidth) {
  const brickWidth = (areaWidth - BRICK_GAP * (BRICK_COLS + 1)) / BRICK_COLS;
  const bricks = [];
  let id = 0;
  for (let row = 0; row < BRICK_ROWS; row++) {
    for (let col = 0; col < BRICK_COLS; col++) {
      bricks.push({
        id: id++,
        x: BRICK_GAP + col * (brickWidth + BRICK_GAP),
        y: BRICK_TOP_OFFSET + row * (BRICK_HEIGHT + BRICK_GAP),
        width: brickWidth,
        colors: BRICK_GRADIENTS[row % BRICK_GRADIENTS.length],
        alive: true,
        removed: false,
        scaleAnim: new Animated.Value(1),
      });
    }
  }
  return bricks;
}

// A button that gently scales down while pressed — used everywhere below
function AnimatedButton({ onPress, style, textStyle, children }) {
  const scale = useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scale, { toValue: 0.94, useNativeDriver: true, speed: 40 }).start();
  };
  const handlePressOut = () => {
    Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 40 }).start();
  };

  return (
    <Pressable onPress={onPress} onPressIn={handlePressIn} onPressOut={handlePressOut}>
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        <Text style={textStyle}>{children}</Text>
      </Animated.View>
    </Pressable>
  );
}

export default function GameScreen() {
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasWon, setHasWon] = useState(false);
  const [hasLost, setHasLost] = useState(false);
  const [finalScore, setFinalScore] = useState(0);
  const [gameAreaSize, setGameAreaSize] = useState({ width: 0, height: 0 });
  const [paddleX, setPaddleX] = useState(0);
  const [, setTick] = useState(0);

  const ballRef = useRef({ x: 0, y: 0, dx: BALL_SPEED, dy: -BALL_SPEED });
  const bricksRef = useRef([]);
  const paddleXRef = useRef(0);
  const highScoreRef = useRef(0);

  // Smoothed paddle position, purely for visuals
  const paddleAnim = useRef(new Animated.Value(0)).current;
  // Gentle glow pulse behind the ball, purely for visuals
  const ballPulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    paddleXRef.current = paddleX;
    Animated.spring(paddleAnim, {
      toValue: paddleX,
      useNativeDriver: false, // animating "left" isn't supported by the native driver
      speed: 20,
      bounciness: 4,
    }).start();
  }, [paddleX]);

  // Endless soft pulse for the ball's glow — starts once and loops forever
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(ballPulse, { toValue: 1.35, duration: 500, useNativeDriver: true }),
        Animated.timing(ballPulse, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  useEffect(() => {
    const loadHighScore = async () => {
      try {
        const savedValue = await AsyncStorage.getItem(HIGH_SCORE_KEY);
        if (savedValue !== null) {
          const parsedValue = parseInt(savedValue, 10);
          setHighScore(parsedValue);
          highScoreRef.current = parsedValue;
        }
      } catch (error) {
        console.log('Failed to load high score:', error);
      }
    };
    loadHighScore();
  }, []);

  const saveHighScoreIfBeaten = async (candidateScore) => {
    if (candidateScore > highScoreRef.current) {
      try {
        await AsyncStorage.setItem(HIGH_SCORE_KEY, candidateScore.toString());
        highScoreRef.current = candidateScore;
        setHighScore(candidateScore);
      } catch (error) {
        console.log('Failed to save high score:', error);
      }
    }
  };

  const resetGame = (width, height) => {
    bricksRef.current = createBricks(width);

    const centeredPaddleX = (width - PADDLE_WIDTH) / 2;
    setPaddleX(centeredPaddleX);
    paddleXRef.current = centeredPaddleX;
    paddleAnim.setValue(centeredPaddleX); // snap instantly, no slide-in on reset

    ballRef.current = {
      x: width / 2 - BALL_SIZE / 2,
      y: height - PADDLE_BOTTOM - PADDLE_HEIGHT - BALL_SIZE - 20,
      dx: BALL_SPEED,
      dy: -BALL_SPEED,
    };

    setScore(0);
    setFinalScore(0);
    setHasWon(false);
    setHasLost(false);
    setTick((t) => t + 1);
  };

  const handleGameAreaLayout = (event) => {
    const { width, height } = event.nativeEvent.layout;
    setGameAreaSize({ width, height });
  };

  useEffect(() => {
    if (gameAreaSize.width > 0 && gameAreaSize.height > 0 && bricksRef.current.length === 0) {
      resetGame(gameAreaSize.width, gameAreaSize.height);
    }
  }, [gameAreaSize]);

  const handleRestartGame = () => {
    if (gameAreaSize.width > 0 && gameAreaSize.height > 0) {
      resetGame(gameAreaSize.width, gameAreaSize.height);
    }
    setIsPlaying(true);
  };

  const moveLeft = () => {
    setPaddleX((prevX) => Math.max(0, prevX - MOVE_STEP));
  };
  const moveRight = () => {
    setPaddleX((prevX) => Math.min(gameAreaSize.width - PADDLE_WIDTH, prevX + MOVE_STEP));
  };

  // Destroys a brick with a shrink-and-fade animation instead of vanishing instantly
  const destroyBrick = (brick) => {
    brick.alive = false;
    Animated.timing(brick.scaleAnim, {
      toValue: 0,
      duration: 160,
      useNativeDriver: true,
    }).start(() => {
      brick.removed = true;
    });
  };

  useEffect(() => {
    if (!isPlaying) return;

    const intervalId = setInterval(() => {
      const ball = ballRef.current;
      let { x, y, dx, dy } = ball;

      x += dx;
      y += dy;

      if (x <= 0) {
        x = 0;
        dx = -dx;
      } else if (x + BALL_SIZE >= gameAreaSize.width) {
        x = gameAreaSize.width - BALL_SIZE;
        dx = -dx;
      }
      if (y <= 0) {
        y = 0;
        dy = -dy;
      }

      const paddleTop = gameAreaSize.height - PADDLE_BOTTOM - PADDLE_HEIGHT;
      const paddleLeft = paddleXRef.current;
      const paddleRight = paddleLeft + PADDLE_WIDTH;
      const ballBottom = y + BALL_SIZE;
      const ballRight = x + BALL_SIZE;

      const isHittingPaddle =
        dy > 0 &&
        ballBottom >= paddleTop &&
        y < paddleTop + PADDLE_HEIGHT &&
        ballRight > paddleLeft &&
        x < paddleRight;

      if (isHittingPaddle) {
        y = paddleTop - BALL_SIZE;
        dy = -Math.abs(dy);
      }

      if (y > gameAreaSize.height) {
        setIsPlaying(false);
        setHasLost(true);
        setFinalScore(score);
        saveHighScoreIfBeaten(score);
      }

      const bricks = bricksRef.current;
      for (let i = 0; i < bricks.length; i++) {
        const brick = bricks[i];
        if (!brick.alive) continue;

        const brickRight = brick.x + brick.width;
        const brickBottom = brick.y + BRICK_HEIGHT;

        const isOverlapping =
          x < brickRight && ballRight > brick.x &&
          y < brickBottom && ballBottom > brick.y;

        if (isOverlapping) {
          destroyBrick(brick);
          dy = -dy;
          setScore((prev) => prev + 1);
          break;
        }
      }

      ballRef.current = { x, y, dx, dy };

      const bricksRemaining = bricksRef.current.filter((b) => b.alive).length;
      if (bricksRemaining === 0) {
        setIsPlaying(false);
        setHasWon(true);
        setFinalScore(score);
        saveHighScoreIfBeaten(score);
      }

      setTick((t) => t + 1);
    }, 16);

    return () => clearInterval(intervalId);
  }, [isPlaying, gameAreaSize]);

  const buttonLabel = isPlaying || hasWon || hasLost ? 'Restart Game' : 'Start Game';

  return (
    <LinearGradient colors={['#1B1B32', '#13131F', '#0A0A14']} style={styles.container}>
      <StatusBar barStyle="light-content" />

      <View style={styles.header}>
        <Text style={styles.title}>Brick Breaker</Text>
      </View>

      <View style={styles.scoreRow}>
        <View style={styles.scoreCard}>
          <Text style={styles.scoreLabel}>SCORE</Text>
          <Text style={styles.scoreValue}>{score}</Text>
        </View>
        <View style={styles.scoreCard}>
          <Text style={styles.scoreLabel}>BEST</Text>
          <Text style={[styles.scoreValue, styles.bestValue]}>{highScore}</Text>
        </View>
      </View>

      <View style={styles.gameArea} onLayout={handleGameAreaLayout}>
        {bricksRef.current
          .filter((brick) => !brick.removed)
          .map((brick) => (
            <Animated.View
              key={brick.id}
              style={[
                styles.brickWrapper,
                {
                  left: brick.x,
                  top: brick.y,
                  width: brick.width,
                  opacity: brick.scaleAnim,
                  transform: [{ scale: brick.scaleAnim }],
                },
              ]}
            >
              <LinearGradient
                colors={brick.colors}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.brick}
              >
                <View style={styles.brickShine} />
              </LinearGradient>
            </Animated.View>
          ))}

        {/* Ball: soft pulsing glow behind a solid gradient core */}
        <Animated.View
          style={[
            styles.ballGlow,
            {
              left: ballRef.current.x - 6,
              top: ballRef.current.y - 6,
              transform: [{ scale: ballPulse }],
            },
          ]}
        />
        <LinearGradient
          colors={['#FFFFFF', '#C6F5F1']}
          style={[styles.ball, { left: ballRef.current.x, top: ballRef.current.y }]}
        >
          <View style={styles.ballHighlight} />
        </LinearGradient>

        <Animated.View style={[styles.paddleWrapper, { left: paddleAnim }]}>
          <LinearGradient colors={['#6FEDE4', '#2CA9A0']} style={styles.paddle}>
            <View style={styles.paddleHighlight} />
          </LinearGradient>
        </Animated.View>

        {hasWon && (
          <LinearGradient colors={['rgba(18,18,31,0.75)', 'rgba(10,10,20,0.97)']} style={styles.overlay}>
            <Text style={styles.winText}>You Win!</Text>
            <Text style={styles.finalScoreText}>Final Score: {finalScore}</Text>
            <Text style={styles.bestScoreText}>Best: {highScore}</Text>
            <AnimatedButton style={styles.overlayButton} textStyle={styles.overlayButtonText} onPress={handleRestartGame}>
              Play Again
            </AnimatedButton>
          </LinearGradient>
        )}

        {hasLost && (
          <LinearGradient colors={['rgba(18,18,31,0.75)', 'rgba(10,10,20,0.97)']} style={styles.overlay}>
            <Text style={styles.loseText}>Game Over</Text>
            <Text style={styles.finalScoreText}>Final Score: {finalScore}</Text>
            <Text style={styles.bestScoreText}>Best: {highScore}</Text>
            <AnimatedButton style={styles.overlayButton} textStyle={styles.overlayButtonText} onPress={handleRestartGame}>
              Play Again
            </AnimatedButton>
          </LinearGradient>
        )}
      </View>

      <View style={styles.controls}>
        <AnimatedButton style={styles.controlButton} textStyle={styles.controlButtonText} onPress={moveLeft}>
          ◀ Move Left
        </AnimatedButton>
        <AnimatedButton style={styles.controlButton} textStyle={styles.controlButtonText} onPress={moveRight}>
          Move Right ▶
        </AnimatedButton>
      </View>

      <AnimatedButton style={styles.startButton} textStyle={styles.startButtonText} onPress={handleRestartGame}>
        {buttonLabel}
      </AnimatedButton>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: { marginBottom: 24 },
  title: {
    fontSize: 36,
    fontWeight: '800',
    color: '#FF5D73',
    letterSpacing: 1,
    textShadowColor: 'rgba(255, 93, 115, 0.4)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 16,
  },

  scoreRow: { flexDirection: 'row', gap: 12, marginBottom: 24 },
  scoreCard: {
    backgroundColor: 'rgba(30, 30, 48, 0.8)',
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(78, 205, 196, 0.25)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  scoreLabel: { fontSize: 13, fontWeight: '600', color: '#8888A0', letterSpacing: 2, marginBottom: 6 },
  scoreValue: { fontSize: 40, fontWeight: '700', color: '#4ECDC4' },
  bestValue: { color: '#FFB86B' },

  gameArea: {
    flex: 1,
    width: '100%',
    backgroundColor: 'rgba(26, 26, 46, 0.6)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(78, 205, 196, 0.2)',
    position: 'relative',
    overflow: 'hidden',
    marginBottom: 16,
  },

  brickWrapper: { position: 'absolute', height: BRICK_HEIGHT },
  brick: {
    flex: 1,
    borderRadius: 6,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
  },
  brickShine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '45%',
    backgroundColor: 'rgba(255,255,255,0.25)',
  },

  ballGlow: {
    position: 'absolute',
    width: BALL_SIZE + 12,
    height: BALL_SIZE + 12,
    borderRadius: (BALL_SIZE + 12) / 2,
    backgroundColor: 'rgba(200, 245, 240, 0.35)',
  },
  ball: {
    position: 'absolute',
    width: BALL_SIZE,
    height: BALL_SIZE,
    borderRadius: BALL_SIZE / 2,
    shadowColor: '#4ECDC4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },
  ballHighlight: {
    position: 'absolute',
    top: 2,
    left: 3,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },

  paddleWrapper: { position: 'absolute', bottom: PADDLE_BOTTOM },
  paddle: {
    width: PADDLE_WIDTH,
    height: PADDLE_HEIGHT,
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: '#4ECDC4',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
  },
  paddleHighlight: {
    position: 'absolute',
    top: 2,
    left: 8,
    right: 8,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
    borderRadius: 2,
  },

  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  winText: { fontSize: 32, fontWeight: '800', color: '#4ECDC4', marginBottom: 4 },
  loseText: { fontSize: 32, fontWeight: '800', color: '#FF5D73', marginBottom: 4 },
  finalScoreText: { fontSize: 18, fontWeight: '600', color: '#F5F5F5' },
  bestScoreText: { fontSize: 14, fontWeight: '600', color: '#FFB86B', marginBottom: 20 },
  overlayButton: {
    backgroundColor: '#4ECDC4',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 24,
  },
  overlayButtonText: { color: '#12121F', fontSize: 16, fontWeight: '700' },

  controls: { flexDirection: 'row', justifyContent: 'space-between', width: '100%', marginBottom: 16, gap: 12 },
  controlButton: {
    flex: 1,
    backgroundColor: 'rgba(30, 30, 48, 0.8)',
    borderWidth: 1,
    borderColor: 'rgba(78, 205, 196, 0.25)',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  controlButtonText: { color: '#4ECDC4', fontSize: 15, fontWeight: '700' },

  startButton: {
    backgroundColor: '#FF5D73',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 30,
    shadowColor: '#FF5D73',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  startButtonText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
});