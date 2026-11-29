#ifndef TABULA_GT_READER_H
#define TABULA_GT_READER_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
void *tabula_gt_open(int fd,uint64_t start,uint64_t end,int mode,int learning,char *error,uint32_t errorSize);
int tabula_gt_next(void *reader,void *output,uint32_t capacity,uint32_t *written,uint64_t *offset,int *done,char *error,uint32_t errorSize);
void tabula_gt_close(void *reader);
#ifdef __cplusplus
}
#endif
#endif
