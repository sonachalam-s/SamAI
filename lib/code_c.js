'use strict';
// C versions of the built-in problems (merged into lib/code.js). Each one compiles with gcc and prints its example.
module.exports = {
'two-sum': `#include <stdio.h>
#include <string.h>

#define SIZE 1024                              // hash table size: must be larger than the array length

// Small open-addressing hash table: value -> index, as in the dictionary idea.
static int slot(int v) { return ((v % SIZE) + SIZE) % SIZE; }

int twoSum(const int *nums, int n, int target, int *out) {
    int keys[SIZE], idx[SIZE]; char used[SIZE]; memset(used, 0, sizeof used);
    for (int i = 0; i < n; i++) {
        int need = target - nums[i];
        for (int h = slot(need); used[h]; h = (h + 1) % SIZE)
            if (keys[h] == need) { out[0] = idx[h]; out[1] = i; return 1; }
        int h = slot(nums[i]);
        while (used[h]) h = (h + 1) % SIZE;
        used[h] = 1; keys[h] = nums[i]; idx[h] = i;
    }
    return 0;                                  // no pair found
}

int main(void) {
    int nums[] = {2, 7, 11, 15}, r[2];
    if (twoSum(nums, 4, 9, r)) printf("[%d, %d]\\n", r[0], r[1]);   // [0, 1]
    return 0;
}`,
'reverse-string': `#include <stdio.h>
#include <string.h>

void reverse(char *s) {
    for (int i = 0, j = (int)strlen(s) - 1; i < j; i++, j--) {
        char t = s[i]; s[i] = s[j]; s[j] = t;
    }
}

int main(void) {
    char s[] = "hello";
    reverse(s);
    printf("%s\\n", s);   // olleh
    return 0;
}`,
'palindrome': `#include <stdio.h>
#include <ctype.h>
#include <string.h>

int isPalindrome(const char *s) {
    int i = 0, j = (int)strlen(s) - 1;
    while (i < j) {
        while (i < j && !isalnum((unsigned char)s[i])) i++;
        while (i < j && !isalnum((unsigned char)s[j])) j--;
        if (tolower((unsigned char)s[i]) != tolower((unsigned char)s[j])) return 0;
        i++; j--;
    }
    return 1;
}

int main(void) {
    printf("%s\\n", isPalindrome("A man, a plan, a canal: Panama") ? "True" : "False");  // True
    printf("%s\\n", isPalindrome("hello") ? "True" : "False");                           // False
    return 0;
}`,
'fibonacci': `#include <stdio.h>

int main(void) {
    int n = 8;
    long long a = 0, b = 1;
    for (int i = 0; i < n; i++) {
        printf("%lld ", a);          // 0 1 1 2 3 5 8 13
        long long next = a + b; a = b; b = next;
    }
    printf("\\n");
    return 0;
}`,
'factorial': `#include <stdio.h>

unsigned long long factorial(int n) {
    unsigned long long r = 1;
    for (int i = 2; i <= n; i++) r *= i;      // fits up to 20!
    return r;
}

int main(void) {
    printf("%llu\\n", factorial(5));   // 120
    return 0;
}`,
'prime': `#include <stdio.h>

int isPrime(int n) {
    if (n < 2) return 0;
    for (int i = 2; (long long)i * i <= n; i++)
        if (n % i == 0) return 0;
    return 1;
}

int main(void) {
    printf("%s %s\\n", isPrime(29) ? "True" : "False", isPrime(30) ? "True" : "False");   // True False
    return 0;
}`,
'binary-search': `#include <stdio.h>

int binarySearch(const int *a, int n, int target) {
    int lo = 0, hi = n - 1;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] == target) return mid;
        if (a[mid] < target) lo = mid + 1; else hi = mid - 1;
    }
    return -1;                                 // not found
}

int main(void) {
    int a[] = {1, 3, 5, 7, 9, 11};
    printf("%d\\n", binarySearch(a, 6, 7));   // 3
    return 0;
}`,
'bubble-sort': `#include <stdio.h>

void bubbleSort(int *a, int n) {
    for (int i = 0; i < n - 1; i++) {
        int swapped = 0;
        for (int j = 0; j < n - 1 - i; j++)
            if (a[j] > a[j + 1]) { int t = a[j]; a[j] = a[j + 1]; a[j + 1] = t; swapped = 1; }
        if (!swapped) break;                   // already sorted
    }
}

int main(void) {
    int a[] = {5, 1, 4, 2, 8}, n = 5;
    bubbleSort(a, n);
    printf("[");
    for (int i = 0; i < n; i++) printf(i ? ", %d" : "%d", a[i]);
    printf("]\\n");                            // [1, 2, 4, 5, 8]
    return 0;
}`,
'merge-sort': `#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void mergeSort(int *a, int n) {
    if (n < 2) return;
    int mid = n / 2;
    mergeSort(a, mid);
    mergeSort(a + mid, n - mid);
    int *tmp = malloc(n * sizeof(int));
    int i = 0, j = mid, k = 0;
    while (i < mid && j < n) tmp[k++] = (a[i] <= a[j]) ? a[i++] : a[j++];
    while (i < mid) tmp[k++] = a[i++];
    while (j < n) tmp[k++] = a[j++];
    memcpy(a, tmp, n * sizeof(int));
    free(tmp);
}

int main(void) {
    int a[] = {38, 27, 43, 3, 9, 82, 10}, n = 7;
    mergeSort(a, n);
    printf("[");
    for (int i = 0; i < n; i++) printf(i ? ", %d" : "%d", a[i]);
    printf("]\\n");                            // [3, 9, 10, 27, 38, 43, 82]
    return 0;
}`,
'fizzbuzz': `#include <stdio.h>

int main(void) {
    for (int i = 1; i <= 15; i++) {
        if (i % 15 == 0) puts("FizzBuzz");
        else if (i % 3 == 0) puts("Fizz");
        else if (i % 5 == 0) puts("Buzz");
        else printf("%d\\n", i);
    }
    return 0;
}`,
'anagram': `#include <stdio.h>
#include <string.h>

int isAnagram(const char *a, const char *b) {
    if (strlen(a) != strlen(b)) return 0;
    int count[256] = {0};
    for (; *a; a++) count[(unsigned char)*a]++;
    for (; *b; b++) if (--count[(unsigned char)*b] < 0) return 0;
    return 1;
}

int main(void) {
    printf("%s\\n", isAnagram("listen", "silent") ? "True" : "False");   // True
    printf("%s\\n", isAnagram("hello", "world") ? "True" : "False");     // False
    return 0;
}`,
'max-subarray': `#include <stdio.h>

// Kadane's algorithm: best sum of a subarray ending here, kept as we scan.
int maxSubArray(const int *a, int n) {
    int cur = a[0], best = a[0];
    for (int i = 1; i < n; i++) {
        cur = (cur + a[i] > a[i]) ? cur + a[i] : a[i];
        if (cur > best) best = cur;
    }
    return best;
}

int main(void) {
    int a[] = {-2, 1, -3, 4, -1, 2, 1, -5, 4};
    printf("%d\\n", maxSubArray(a, 9));   // 6
    return 0;
}`,
'reverse-linked-list': `#include <stdio.h>
#include <stdlib.h>

struct Node { int val; struct Node *next; };

struct Node *reverse(struct Node *head) {
    struct Node *prev = NULL;
    while (head) {
        struct Node *next = head->next;
        head->next = prev;
        prev = head;
        head = next;
    }
    return prev;
}

int main(void) {
    struct Node *head = NULL, *tail = NULL;
    for (int v = 1; v <= 4; v++) {
        struct Node *n = malloc(sizeof *n); n->val = v; n->next = NULL;
        if (tail) tail->next = n; else head = n;
        tail = n;
    }
    head = reverse(head);
    for (struct Node *p = head; p; p = p->next) printf("%d ", p->val);   // 4 3 2 1
    printf("\\n");
    return 0;
}`,
'gcd': `#include <stdio.h>

int gcd(int a, int b) {
    while (b) { int t = a % b; a = b; b = t; }   // Euclid's algorithm
    return a;
}

int main(void) {
    printf("%d\\n", gcd(48, 18));   // 6
    return 0;
}`,
'valid-parentheses': `#include <stdio.h>
#include <string.h>

int isValid(const char *s) {
    char stack[256]; int top = 0;
    for (; *s; s++) {
        if (*s == '(' || *s == '[' || *s == '{') { if (top == 255) return 0; stack[top++] = *s; }
        else {
            if (!top) return 0;
            char o = stack[--top];
            if ((*s == ')' && o != '(') || (*s == ']' && o != '[') || (*s == '}' && o != '{')) return 0;
        }
    }
    return top == 0;
}

int main(void) {
    printf("%s\\n", isValid("{[()]}") ? "True" : "False");   // True
    printf("%s\\n", isValid("([)]") ? "True" : "False");     // False
    return 0;
}`,
};
